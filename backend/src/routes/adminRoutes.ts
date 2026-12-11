import { Router, type RequestHandler } from 'express';
import { requireAdmin } from '../middleware/authMiddleware';
import type { BookingService } from '../services/bookingService';

export function createAdminRouter(
  bookingService: BookingService,
  authenticate: RequestHandler
): Router {
  const router = Router();

  router.use(authenticate, requireAdmin);

  router.get('/bookings', (_req, res, next) => {
    try {
      const bookings = bookingService.getAllBookings();
      const confirmed = bookings.filter((b) => b.status === 'confirmed');
      const totalRevenue = Number(
        confirmed.reduce((acc, b) => acc + b.totalPrice, 0).toFixed(2)
      );
      const totalTicketsSold = confirmed.reduce((acc, b) => acc + b.tickets, 0);

      res.status(200).json({
        summary: {
          totalBookings: bookings.length,
          confirmedBookings: confirmed.length,
          totalRevenue,
          totalTicketsSold
        },
        bookings
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

