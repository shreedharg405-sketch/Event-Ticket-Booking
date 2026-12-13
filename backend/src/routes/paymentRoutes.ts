import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { CorrelatedRequest } from '../middleware/correlationMiddleware';
import type { PaymentService } from '../services/paymentService';
import type { PaymentWebhookService } from '../services/paymentWebhookService';

function parseOptionalTicketMode(raw: unknown): 'individual' | 'group' | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (raw === 'individual' || raw === 'group') return raw;
  throw new ValidationError('ticketMode must be either "individual" or "group"');
}

function parseIdParam(rawId: string | string[] | undefined, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return parsed;
}

interface RawBodyRequest extends CorrelatedRequest {
  rawBody?: string;
}

export function createRazorpayWebhookHandler(
  paymentService: PaymentService,
  paymentWebhookService?: PaymentWebhookService
): RequestHandler {
  return async (req: RawBodyRequest, res, next) => {
    try {
      const rawBody =
        typeof req.rawBody === 'string'
          ? req.rawBody
          : JSON.stringify(req.body ?? {});
      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const evtHeader = req.headers['x-razorpay-event-id'];
      const eventId = Array.isArray(evtHeader) ? evtHeader[0] : evtHeader;

      const result = paymentWebhookService
        ? await paymentWebhookService.processWebhook(
            rawBody,
            signature,
            eventId,
            req.correlationId
          )
        : await paymentService.handleWebhook(rawBody, signature);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export function createPaymentRouter(
  paymentService: PaymentService,
  authenticate: RequestHandler,
  idempotencyMiddleware?: RequestHandler,
  paymentWebhookService?: PaymentWebhookService
): Router {
  const router = Router();
  const withIdempotency: RequestHandler =
    idempotencyMiddleware ?? ((_req, _res, next) => next());

  // Razorpay webhook relies on HMAC signature of raw payload rather than user JWT
  router.post('/webhook', createRazorpayWebhookHandler(paymentService, paymentWebhookService));

  router.use(authenticate);

  router.post('/create-order', withIdempotency, async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const result = await paymentService.createOrder(req.user!.userId, bookingId);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/verify', withIdempotency, async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const ticketMode = parseOptionalTicketMode(req.body?.ticketMode);
      const result = await paymentService.verifyPayment(req.user!.userId, {
        bookingId,
        razorpayOrderId: String(req.body?.razorpayOrderId || ''),
        razorpayPaymentId: String(req.body?.razorpayPaymentId || ''),
        razorpaySignature: String(req.body?.razorpaySignature || ''),
        ticketMode
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/simulate-test', withIdempotency, async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const outcome = req.body?.outcome === 'failure' ? 'failure' : 'success';
      const ticketMode = parseOptionalTicketMode(req.body?.ticketMode);
      const result = await paymentService.simulateTestPayment(req.user!.userId, {
        bookingId,
        razorpayOrderId: String(req.body?.razorpayOrderId || ''),
        outcome,
        ticketMode
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/refund', withIdempotency, async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const result = await paymentService.refundPayment(
        req.user!.userId,
        req.user!.role,
        bookingId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:bookingId', (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = parseIdParam(req.params.bookingId, 'booking ID');
      const payment = paymentService.getPaymentByBookingId(
        req.user!.userId,
        req.user!.role,
        bookingId
      );
      res.status(200).json({ payment });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
