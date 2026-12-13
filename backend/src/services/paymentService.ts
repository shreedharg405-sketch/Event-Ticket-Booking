import crypto from 'node:crypto';
import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Booking, Payment, Ticket, TicketPassMode } from '../domain/types';
import type {
  IBookingRepository,
  IEventRepository,
  IPaymentRepository,
  ISeatRepository
} from '../repositories/interfaces';
import type { TicketService } from './ticketService';
import { logger } from '../utils/logger';
import { withRetry } from '../utils/retry';

export interface RazorpayWebhookPayload {
  id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
      };
    };
  };
}

export interface CreateOrderResult {
  payment: Payment;
  keyId: string;
  currency: 'INR';
  mode: 'test_sandbox' | 'razorpay_live_test';
}

export interface VerifyPaymentResult {
  booking: Booking;
  payment: Payment;
  tickets: Ticket[];
}

export class PaymentService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly bookingRepository: IBookingRepository,
    private readonly paymentRepository: IPaymentRepository,
    private readonly seatRepository: ISeatRepository,
    private readonly eventRepository: IEventRepository,
    private readonly ticketService: TicketService,
    private readonly razorpayKeyId: string,
    private readonly razorpayKeySecret: string,
    private readonly razorpayWebhookSecret: string
  ) {}

  async createOrder(userId: number, bookingId: number): Promise<CreateOrderResult> {
    this.seatRepository.releaseExpiredHolds(new Date().toISOString());

    const booking = this.bookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.userId !== userId) {
      throw new ForbiddenError('You can only create a payment order for your own booking');
    }
    if (booking.status === 'expired') {
      throw new ConflictError('Seat hold has expired; please select seats again');
    }
    if (booking.status !== 'pending_payment') {
      throw new ConflictError(`Booking is already ${booking.status}`);
    }

    const heldSeats = this.seatRepository.findByBookingId(bookingId);
    const nowMs = Date.now();
    const hasExpiredSeat =
      heldSeats.length === 0 ||
      heldSeats.some(
        (s) =>
          s.status !== 'HELD' ||
          !s.holdExpiresAt ||
          new Date(s.holdExpiresAt).getTime() <= nowMs
      );
    if (hasExpiredSeat) {
      this.seatRepository.releaseExpiredHolds(new Date().toISOString());
      throw new ConflictError('Seat hold has expired; please select seats again');
    }

    const amountPaise = Math.round(booking.totalPrice * 100);
    const existing = this.paymentRepository.findByBookingId(bookingId);
    if (existing && existing.status === 'CREATED' && existing.amountPaise === amountPaise) {
      return {
        payment: existing,
        keyId: this.razorpayKeyId,
        currency: 'INR',
        mode: 'test_sandbox'
      };
    }

    let orderId = `order_rzp_${crypto.randomBytes(8).toString('hex')}`;
    let mode: 'test_sandbox' | 'razorpay_live_test' = 'test_sandbox';

    if (process.env.RAZORPAY_USE_LIVE_API === 'true') {
      const auth = Buffer.from(
        `${this.razorpayKeyId}:${this.razorpayKeySecret}`
      ).toString('base64');
      const data = await withRetry(
        async () => {
          const res = await fetch('https://api.razorpay.com/v1/orders', {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              amount: amountPaise,
              currency: 'INR',
              receipt: `booking_${bookingId}`
            }),
            signal: AbortSignal.timeout(8000)
          });
          if (res.status >= 500 || res.status === 429) {
            const err = new Error(`Razorpay transient HTTP ${res.status}`) as Error & {
              status: number;
            };
            err.status = res.status;
            throw err;
          }
          if (!res.ok) {
            const text = await res.text();
            throw new ValidationError(`Razorpay order creation failed: ${text}`);
          }
          return (await res.json()) as { id: string };
        },
        {
          maxAttempts: 3,
          baseDelayMs: 250,
          onRetry: (attempt, err, delayMs) => {
            logger.warn('Retrying Razorpay createOrder request after transient failure', {
              bookingId,
              attempt,
              delayMs,
              error: err instanceof Error ? err.message : String(err)
            });
          }
        }
      );
      orderId = data.id;
      mode = 'razorpay_live_test';
    }

    const payment = this.paymentRepository.create({
      bookingId,
      razorpayOrderId: orderId,
      amountPaise,
      status: 'CREATED'
    });

    return {
      payment,
      keyId: this.razorpayKeyId,
      currency: 'INR',
      mode
    };
  }

  async verifyPayment(
    userId: number,
    input: {
      bookingId: number;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
      ticketMode?: TicketPassMode;
    }
  ): Promise<VerifyPaymentResult> {
    if (
      !input.razorpayOrderId ||
      !input.razorpayPaymentId ||
      !input.razorpaySignature
    ) {
      throw new ValidationError('Missing Razorpay payment verification fields');
    }

    const payment = this.paymentRepository.findByOrderId(input.razorpayOrderId);
    if (!payment || payment.bookingId !== input.bookingId) {
      throw new NotFoundError('Payment order not found for this booking');
    }

    const booking = this.bookingRepository.findById(input.bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.userId !== userId) {
      throw new ForbiddenError('You do not own this booking');
    }

    const expectedSig = crypto
      .createHmac('sha256', this.razorpayKeySecret)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest('hex');

    if (!safeHexEqual(expectedSig, input.razorpaySignature)) {
      throw new ValidationError('Invalid Razorpay payment signature');
    }

    const existingWithPaymentId = this.paymentRepository.findByPaymentId(input.razorpayPaymentId);
    if (existingWithPaymentId && existingWithPaymentId.id !== payment.id) {
      throw new ConflictError('Razorpay payment ID has already been applied to another booking');
    }

    const resolvedTicketMode: TicketPassMode =
      input.ticketMode === 'group' ? 'group' : booking.ticketMode ?? 'individual';
    if (input.ticketMode) {
      this.bookingRepository.updateTicketMode?.(booking.id, resolvedTicketMode);
    }

    const confirmed = this.confirmPaymentAndBookingInTx(
      payment.id,
      booking.id,
      input.razorpayPaymentId
    );

    const tickets = await this.ticketService.issueTicketsForBooking(
      booking.id,
      resolvedTicketMode
    );

    return {
      ...confirmed,
      tickets
    };
  }

  async handleWebhook(
    rawBody: string,
    signatureHeader: string | undefined
  ): Promise<{ processed: boolean; idempotent?: boolean; event?: string }> {
    if (!signatureHeader) {
      throw new ValidationError('Missing x-razorpay-signature header');
    }

    const expectedSig = crypto
      .createHmac('sha256', this.razorpayWebhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!safeHexEqual(expectedSig, signatureHeader)) {
      throw new ValidationError('Invalid Razorpay webhook signature');
    }

    let payload: RazorpayWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
    } catch {
      throw new ValidationError('Malformed webhook JSON payload');
    }

    return this.processVerifiedWebhookPayload(payload);
  }

  async processVerifiedWebhookPayload(
    payload: RazorpayWebhookPayload
  ): Promise<{ processed: boolean; idempotent?: boolean; event?: string }> {
    const eventType = payload.event || '';
    const entity = payload.payload?.payment?.entity;
    if (!entity?.order_id) {
      return { processed: false, event: eventType };
    }

    const payment = this.paymentRepository.findByOrderId(entity.order_id);
    if (!payment) {
      return { processed: false, event: eventType };
    }

    if (eventType === 'payment.captured') {
      if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
        return { processed: true, idempotent: true, event: eventType };
      }
      if (typeof entity.amount === 'number' && entity.amount !== payment.amountPaise) {
        this.paymentRepository.updateStatus(payment.id, 'FAILED', entity.id ?? null);
        throw new ValidationError('Payment amount mismatch in webhook');
      }
      this.confirmPaymentAndBookingInTx(
        payment.id,
        payment.bookingId,
        entity.id || 'pay_webhook'
      );
      await this.ticketService.issueTicketsForBooking(payment.bookingId);
      return { processed: true, event: eventType };
    }

    if (eventType === 'payment.failed') {
      runInTransaction(this.db, () => {
        if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') return;
        this.paymentRepository.updateStatus(payment.id, 'FAILED', entity.id ?? null);
        const booking = this.bookingRepository.findById(payment.bookingId);
        if (booking && booking.status === 'pending_payment') {
          this.seatRepository.releaseSeatsByBookingId(booking.id);
          this.bookingRepository.updateStatus(booking.id, 'expired');
          this.eventRepository.syncAvailableSeatsCount(booking.eventId);
        }
      });
      return { processed: true, event: eventType };
    }

    return { processed: false, event: eventType };
  }

  async refundPayment(
    userId: number,
    role: string,
    bookingId: number
  ): Promise<{ booking: Booking; payment: Payment; idempotent?: boolean }> {
    const currentPayment = this.paymentRepository.findByBookingId(bookingId);
    if (
      process.env.RAZORPAY_USE_LIVE_API === 'true' &&
      currentPayment?.status === 'CAPTURED' &&
      currentPayment.paymentId
    ) {
      const auth = Buffer.from(`${this.razorpayKeyId}:${this.razorpayKeySecret}`).toString('base64');
      await withRetry(
        async () => {
          const response = await fetch(
            `https://api.razorpay.com/v1/payments/${encodeURIComponent(currentPayment.paymentId!)}/refund`,
            {
              method: 'POST',
              headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ amount: currentPayment.amountPaise }),
              signal: AbortSignal.timeout(8000)
            }
          );
          if (response.status >= 500 || response.status === 429) {
            const error = new Error(`Razorpay refund transient HTTP ${response.status}`) as Error & { status: number };
            error.status = response.status;
            throw error;
          }
          if (!response.ok) {
            throw new ValidationError(`Razorpay refund failed: ${await response.text()}`);
          }
          return response.json();
        },
        { maxAttempts: 3, baseDelayMs: 250 }
      );
    }

    return runInTransaction(this.db, () => {
      const booking = this.bookingRepository.findById(bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }
      if (role !== 'admin' && booking.userId !== userId) {
        throw new ForbiddenError('You do not have access to refund this booking');
      }

      const payment = this.paymentRepository.findByBookingId(bookingId);
      if (!payment) {
        throw new NotFoundError('No payment record found for this booking');
      }

      if (payment.status === 'REFUNDED') {
        return { booking, payment, idempotent: true };
      }
      if (payment.status !== 'CAPTURED') {
        throw new ConflictError(`Cannot refund payment in status ${payment.status}`);
      }

      if (booking.status === 'confirmed') {
        this.seatRepository.releaseSeatsByBookingId(booking.id);
        this.bookingRepository.updateStatus(booking.id, 'cancelled');
        this.eventRepository.syncAvailableSeatsCount(booking.eventId);
      }

      const refundId = payment.refundId ?? `rfnd_${crypto.randomBytes(6).toString('hex')}`;
      const refundedAt = new Date().toISOString();
      const refundedPayment = this.paymentRepository.markRefunded(
        payment.id,
        refundId,
        refundedAt
      );
      const updatedBooking = this.bookingRepository.findById(booking.id) ?? booking;

      if (!refundedPayment) {
        throw new Error('Failed to persist payment refund status');
      }

      logger.info('Payment refunded successfully', {
        userId,
        bookingId,
        paymentId: payment.paymentId ?? undefined,
        refundId
      });

      return { booking: updatedBooking, payment: refundedPayment };
    });
  }

  getPaymentByBookingId(
    userId: number,
    role: string,
    bookingId: number
  ): Payment {
    const booking = this.bookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (role !== 'admin' && booking.userId !== userId) {
      throw new ForbiddenError('You do not have access to this payment');
    }
    const payment = this.paymentRepository.findByBookingId(bookingId);
    if (!payment) {
      throw new NotFoundError('No payment record found for this booking');
    }
    return payment;
  }

  /**
   * Localhost Razorpay test-mode simulator (disabled when RAZORPAY_USE_LIVE_API=true).
   * Signs on the server so RAZORPAY_KEY_SECRET is never exposed to the frontend.
   */
  async simulateTestPayment(
    userId: number,
    input: {
      bookingId: number;
      razorpayOrderId: string;
      outcome: 'success' | 'failure';
      ticketMode?: TicketPassMode;
    }
  ): Promise<VerifyPaymentResult | { failed: true; message: string }> {
    if (process.env.RAZORPAY_USE_LIVE_API === 'true') {
      throw new ForbiddenError('Test payment simulation is disabled in live API mode');
    }

    if (input.outcome === 'failure') {
      const rawBody = JSON.stringify({
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: `pay_fail_${crypto.randomBytes(6).toString('hex')}`,
              order_id: input.razorpayOrderId
            }
          }
        }
      });
      const sig = crypto
        .createHmac('sha256', this.razorpayWebhookSecret)
        .update(rawBody)
        .digest('hex');
      await this.handleWebhook(rawBody, sig);
      return {
        failed: true,
        message: 'Simulated payment failure: held seats have been released.'
      };
    }

    const paymentId = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    const signature = crypto
      .createHmac('sha256', this.razorpayKeySecret)
      .update(`${input.razorpayOrderId}|${paymentId}`)
      .digest('hex');

    return this.verifyPayment(userId, {
      bookingId: input.bookingId,
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      ticketMode: input.ticketMode
    });
  }

  private confirmPaymentAndBookingInTx(
    paymentIdPk: number,
    bookingId: number,
    razorpayPaymentId: string
  ): { booking: Booking; payment: Payment } {
    return runInTransaction(this.db, () => {
      const nowIso = new Date().toISOString();
      const booking = this.bookingRepository.findById(bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      const existingPayment = this.paymentRepository.findByBookingId(bookingId);
      if (!existingPayment) {
        throw new NotFoundError('Payment record not found');
      }

      if (booking.status === 'confirmed' && existingPayment.status === 'CAPTURED') {
        return { booking, payment: existingPayment };
      }

      const seats = this.seatRepository.findByBookingId(bookingId);
      const holdExpired =
        booking.status === 'expired' ||
        booking.status === 'cancelled' ||
        seats.length === 0 ||
        seats.some(
          (s) =>
            s.status !== 'HELD' ||
            s.bookingId !== bookingId ||
            !s.holdExpiresAt ||
            s.holdExpiresAt <= nowIso
        );

      if (holdExpired) {
        this.seatRepository.releaseSeatsByBookingId(bookingId);
        if (booking.status === 'pending_payment') {
          this.bookingRepository.updateStatus(bookingId, 'expired');
        }
        this.eventRepository.syncAvailableSeatsCount(booking.eventId);
        this.paymentRepository.updateStatus(paymentIdPk, 'FAILED', razorpayPaymentId);
        throw new ConflictError(
          'Seat hold expired before payment completed; payment rejected for refund reconciliation'
        );
      }

      this.seatRepository.markSeatsBooked(
        seats.map((s) => s.id),
        bookingId
      );
      const updatedBooking = this.bookingRepository.updateStatus(bookingId, 'confirmed');
      const updatedPayment = this.paymentRepository.updateStatus(
        paymentIdPk,
        'CAPTURED',
        razorpayPaymentId
      );
      this.eventRepository.syncAvailableSeatsCount(booking.eventId);

      if (!updatedBooking || !updatedPayment) {
        throw new Error('Failed to update confirmed booking and payment state');
      }

      return { booking: updatedBooking, payment: updatedPayment };
    });
  }
}

export function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
