import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Event, Ticket, TicketPassMode, TicketWithEvent } from '../domain/types';
import type {
  IBookingRepository,
  IEventRepository,
  ISeatRepository,
  ITicketRepository
} from '../repositories/interfaces';
import { safeHexEqual } from './paymentService';

export interface DecodedQrToken {
  ticketCode: string;
  eventId: number;
  nonce: string;
  tokenHash: string;
}

export class TicketService {
  private readonly signingSecret: string;

  constructor(
    private readonly db: SqliteDatabase,
    private readonly ticketRepository: ITicketRepository,
    private readonly bookingRepository: IBookingRepository,
    private readonly eventRepository: IEventRepository,
    private readonly seatRepository: ISeatRepository,
    qrSigningSecret = process.env.QR_SIGNING_SECRET || 'eventpulse-qr-signing-secret-v1'
  ) {
    this.signingSecret = qrSigningSecret;
  }

  signQrToken(input: { ticketCode: string; eventId: number; nonce: string }): string {
    const payloadObj = {
      c: input.ticketCode,
      e: input.eventId,
      n: input.nonce
    };
    const encodedPayload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encodedPayload)
      .digest('hex');
    return `ep1.${encodedPayload}.${signature}`;
  }

  verifyQrToken(rawToken: string): DecodedQrToken | null {
    if (typeof rawToken !== 'string') return null;
    const trimmed = rawToken.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3 || parts[0] !== 'ep1') {
      return null;
    }

    const [, encodedPayload, signature] = parts;
    if (!encodedPayload || !signature) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encodedPayload)
      .digest('hex');

    if (!safeHexEqual(expectedSig, signature)) {
      return null;
    }

    try {
      const jsonStr = Buffer.from(encodedPayload, 'base64url').toString('utf8');
      const parsed = JSON.parse(jsonStr) as { c?: unknown; e?: unknown; n?: unknown };
      if (
        typeof parsed.c !== 'string' ||
        typeof parsed.e !== 'number' ||
        typeof parsed.n !== 'string' ||
        !parsed.c.trim()
      ) {
        return null;
      }
      const tokenHash = crypto.createHash('sha256').update(trimmed).digest('hex');
      return {
        ticketCode: parsed.c.trim(),
        eventId: parsed.e,
        nonce: parsed.n,
        tokenHash
      };
    } catch {
      return null;
    }
  }

  private async issueSinglePass(params: {
    bookingId: number;
    bookingSeatId: number;
    seatLabel: string;
    passType: TicketPassMode;
    seatCount: number;
    ticketCode: string;
    event: Event;
  }): Promise<Ticket> {
    const nonce = crypto.randomBytes(12).toString('hex');
    const qrToken = this.signQrToken({
      ticketCode: params.ticketCode,
      eventId: params.event.id,
      nonce
    });
    const qrTokenHash = crypto.createHash('sha256').update(qrToken).digest('hex');

    const qrCodeDataUrl = await QRCode.toDataURL(qrToken, {
      width: 240,
      margin: 1,
      color: {
        dark: '#26364A',
        light: '#FFFFFF'
      }
    });

    const created = this.ticketRepository.create({
      bookingId: params.bookingId,
      bookingSeatId: params.bookingSeatId,
      seatLabel: params.seatLabel,
      passType: params.passType,
      seatCount: params.seatCount,
      ticketCode: params.ticketCode,
      qrTokenHash,
      qrCodeDataUrl,
      status: 'ACTIVE'
    });

    return { ...created, qrToken };
  }

  async issueTicketsForBooking(
    bookingId: number,
    ticketMode?: TicketPassMode
  ): Promise<Ticket[]> {
    const existing = this.ticketRepository.findByBookingId(bookingId);
    if (existing.length > 0) {
      return existing;
    }

    const booking = this.bookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.status !== 'confirmed') {
      throw new ValidationError('QR tickets can only be issued for confirmed bookings');
    }

    const event = this.eventRepository.findById(booking.eventId);
    if (!event) {
      throw new NotFoundError('Event not found');
    }

    const seats = this.seatRepository.findByBookingId(bookingId);
    if (seats.length === 0) {
      throw new ValidationError('No seats linked to this booking');
    }

    const effectiveMode: TicketPassMode =
      (ticketMode ?? booking.ticketMode) === 'group' && seats.length > 1
        ? 'group'
        : 'individual';

    if (effectiveMode === 'group') {
      const groupTicketCode = `TKT-GRP-${event.eventCode}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;
      const groupPass = await this.issueSinglePass({
        bookingId,
        bookingSeatId: seats[0].id,
        seatLabel: seats.map((s) => s.seatLabel).join(', '),
        passType: 'group',
        seatCount: seats.length,
        ticketCode: groupTicketCode,
        event
      });
      return [groupPass];
    }

    const issued: Ticket[] = [];
    for (const seat of seats) {
      const ticketCode = `TKT-${event.eventCode}-${seat.seatLabel}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;

      issued.push(
        await this.issueSinglePass({
          bookingId,
          bookingSeatId: seat.id,
          seatLabel: seat.seatLabel,
          passType: 'individual',
          seatCount: 1,
          ticketCode,
          event
        })
      );
    }

    return issued;
  }

  getUserTickets(userId: number): TicketWithEvent[] {
    return this.ticketRepository.findByUserIdWithEvent(userId);
  }

  getTicketById(userId: number, role: string, ticketId: number): TicketWithEvent {
    const ticket = this.ticketRepository.findByIdWithEvent(ticketId);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }
    const booking = this.bookingRepository.findById(ticket.bookingId);
    if (role !== 'admin' && role !== 'validator' && booking?.userId !== userId) {
      throw new ForbiddenError('You do not have access to this ticket');
    }
    return ticket;
  }

  validateTicket(rawInput: string): {
    valid: boolean;
    reason?: string;
    ticket: TicketWithEvent;
  } {
    const ticketCode = this.extractTicketCode(rawInput);
    const ticket = this.ticketRepository.findByCodeWithEvent(ticketCode);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    if (ticket.status === 'CANCELLED' || ticket.bookingStatus !== 'confirmed') {
      return {
        valid: false,
        reason: `Ticket is invalid (booking status: ${ticket.bookingStatus})`,
        ticket
      };
    }

    if (ticket.verificationStatus === 'verified' || ticket.checkedInAt) {
      const timeRef = ticket.verifiedAt || ticket.checkedInAt || '';
      return {
        valid: false,
        reason: `Ticket already checked in at ${new Date(timeRef).toLocaleString()}`,
        ticket
      };
    }

    const gateOpensAt = this.getCheckInWindowOpenTime(ticket.event.dateTime);
    if (gateOpensAt && Date.now() < gateOpensAt.getTime()) {
      return {
        valid: false,
        reason: `Ticket not valid yet — check-in opens 2 hours before event start (${gateOpensAt.toLocaleString()})`,
        ticket
      };
    }

    return {
      valid: true,
      ticket
    };
  }

  private getCheckInWindowOpenTime(eventDateTime: string): Date | null {
    const eventStartMs = Date.parse(eventDateTime);
    if (Number.isNaN(eventStartMs)) return null;
    return new Date(eventStartMs - 2 * 60 * 60 * 1000);
  }

  checkInTicket(ticketId: number): TicketWithEvent {
    return runInTransaction(this.db, () => {
      const ticket = this.ticketRepository.findByIdWithEvent(ticketId);
      if (!ticket) {
        throw new NotFoundError('Ticket not found');
      }

      if (ticket.status === 'CANCELLED' || ticket.bookingStatus !== 'confirmed') {
        throw new ValidationError('Cancelled or unconfirmed tickets cannot be checked in');
      }

      const gateOpensAt = this.getCheckInWindowOpenTime(ticket.event.dateTime);
      if (gateOpensAt && Date.now() < gateOpensAt.getTime()) {
        throw new ValidationError(
          `Ticket not valid yet — check-in opens 2 hours before event start (${gateOpensAt.toLocaleString()})`
        );
      }

      if (ticket.verificationStatus === 'verified' || ticket.checkedInAt) {
        throw new ConflictError('Duplicate entry rejected: ticket has already been checked in');
      }

      const checkedInAt = new Date().toISOString();
      this.ticketRepository.markCheckedIn(ticketId, checkedInAt);

      const updated = this.ticketRepository.findByIdWithEvent(ticketId);
      if (!updated) {
        throw new NotFoundError('Ticket not found');
      }
      return updated;
    });
  }

  private extractTicketCode(rawInput: string): string {
    if (typeof rawInput !== 'string' || !rawInput.trim()) {
      throw new ValidationError('ticketCode is required');
    }
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('ep1.')) {
      const decoded = this.verifyQrToken(trimmed);
      if (!decoded) {
        throw new ValidationError('Invalid signed QR ticket token');
      }
      return decoded.ticketCode;
    }
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { ticketCode?: string };
        if (parsed.ticketCode) {
          return parsed.ticketCode.trim();
        }
      } catch {
        // Fall back to raw string
      }
    }
    return trimmed;
  }
}
