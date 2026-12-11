import { Router, type Request, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { PaymentService } from '../services/paymentService';

function parseIdParam(rawId: string | string[] | undefined, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return parsed;
}

interface RawBodyRequest extends Request {
  rawBody?: string;
}

export function createPaymentRouter(
  paymentService: PaymentService,
  authenticate: RequestHandler
): Router {
  const router = Router();

  // Razorpay webhook relies on HMAC signature of raw payload rather than user JWT
  router.post('/webhook', async (req: RawBodyRequest, res, next) => {
    try {
      const rawBody =
        typeof req.rawBody === 'string'
          ? req.rawBody
          : JSON.stringify(req.body ?? {});
      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const result = await paymentService.handleWebhook(rawBody, signature);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.use(authenticate);

  router.post('/create-order', async (req: AuthenticatedRequest, res, next) => {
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

  router.post('/verify', async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const result = await paymentService.verifyPayment(req.user!.userId, {
        bookingId,
        razorpayOrderId: String(req.body?.razorpayOrderId || ''),
        razorpayPaymentId: String(req.body?.razorpayPaymentId || ''),
        razorpaySignature: String(req.body?.razorpaySignature || '')
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/simulate-test', async (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = Number(req.body?.bookingId);
      if (!Number.isInteger(bookingId) || bookingId < 1) {
        throw new ValidationError('Valid bookingId is required');
      }
      const outcome = req.body?.outcome === 'failure' ? 'failure' : 'success';
      const result = await paymentService.simulateTestPayment(req.user!.userId, {
        bookingId,
        razorpayOrderId: String(req.body?.razorpayOrderId || ''),
        outcome
      });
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
