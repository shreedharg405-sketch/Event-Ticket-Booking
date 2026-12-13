import crypto from 'node:crypto';
import { ValidationError } from '../domain/errors';
import type { IWebhookEventRepository } from '../repositories/interfaces';
import { logger } from '../utils/logger';
import { safeHexEqual, type PaymentService, type RazorpayWebhookPayload } from './paymentService';

export interface ProcessWebhookResult {
  processed: boolean;
  idempotent?: boolean;
  event?: string;
  eventId: string;
}

export class PaymentWebhookService {
  constructor(
    private readonly webhookEventRepository: IWebhookEventRepository,
    private readonly paymentService: PaymentService,
    private readonly razorpayWebhookSecret: string
  ) {}

  async processWebhook(
    rawBody: string,
    signatureHeader: string | undefined,
    explicitEventId?: string,
    correlationId?: string
  ): Promise<ProcessWebhookResult> {
    if (!signatureHeader) {
      throw new ValidationError('Missing x-razorpay-signature header');
    }

    const expectedSig = crypto
      .createHmac('sha256', this.razorpayWebhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!safeHexEqual(expectedSig, signatureHeader)) {
      logger.warn('Rejected webhook with invalid signature', { correlationId });
      throw new ValidationError('Invalid Razorpay webhook signature');
    }

    let payload: RazorpayWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
    } catch {
      throw new ValidationError('Malformed webhook JSON payload');
    }

    const eventType = payload.event || 'unknown';
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const entity = payload.payload?.payment?.entity;

    const eventId =
      explicitEventId?.trim() ||
      payload.id?.trim() ||
      `derived:${eventType}:${entity?.order_id ?? 'no_order'}:${entity?.id ?? 'no_pay'}:${payloadHash.slice(0, 16)}`;

    const registration = this.webhookEventRepository.tryRegisterEvent({
      provider: 'razorpay',
      eventId,
      eventType,
      payloadHash
    });

    if (!registration.isNew) {
      logger.info('Duplicate Razorpay webhook skipped idempotently', {
        correlationId,
        webhookEventId: eventId,
        eventType
      });
      return {
        processed: true,
        idempotent: true,
        event: eventType,
        eventId
      };
    }

    logger.info('Processing new Razorpay webhook event', {
      correlationId,
      webhookEventId: eventId,
      eventType
    });

    const result = await this.paymentService.processVerifiedWebhookPayload(payload);
    return {
      processed: result.processed,
      idempotent: result.idempotent,
      event: result.event,
      eventId
    };
  }
}

