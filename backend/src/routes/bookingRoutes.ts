import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { BookingService } from '../services/bookingService';

function parseIdParam(rawId: string | string[] | undefined, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return parsed;
}

export function createBookingRouter(
  bookingService: BookingService,
  authenticate: RequestHandler,
  idempotencyMiddleware?: RequestHandler
): Router {
  const withIdempotency: RequestHandler =
    idempotencyMiddleware ?? ((_req, _res, next) => next());
  const router = Router();

  router.use(authenticate);

  router.get('/me', (req: AuthenticatedRequest, res, next) => {
    try {
      const bookings = bookingService.getUserBookings(req.user!.userId);
      res.status(200).json({ bookings });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = parseIdParam(req.params.id, 'booking ID');
      const booking = bookingService.getBookingById(
        req.user!.userId,
        req.user!.role,
        bookingId
      );
      res.status(200).json({ booking });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/cancel', withIdempotency, (req: AuthenticatedRequest, res, next) => {
    try {
      const bookingId = parseIdParam(req.params.id, 'booking ID');
      const result = bookingService.cancelBooking(req.user!.userId, bookingId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
