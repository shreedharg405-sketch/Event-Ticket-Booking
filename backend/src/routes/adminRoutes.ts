import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import { requireAdmin } from '../middleware/authMiddleware';
import type { AuthService } from '../services/authService';
import type { BookingService } from '../services/bookingService';

export function createAdminRouter(
  bookingService: BookingService,
  authenticate: RequestHandler,
  authService?: AuthService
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

  if (authService) {
    router.get('/validators', (_req, res, next) => {
      try {
        const validators = authService.listValidators();
        res.status(200).json({ validators });
      } catch (error) {
        next(error);
      }
    });

    router.post('/validators', async (req, res, next) => {
      try {
        const validator = await authService.createValidatorUser({
          name: req.body?.name,
          email: req.body?.email,
          password: req.body?.password
        });
        res.status(201).json({ validator });
      } catch (error) {
        next(error);
      }
    });

    router.delete('/validators/:id', (req, res, next) => {
      try {
        const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const validatorId = Number(rawId);
        if (!rawId || !Number.isInteger(validatorId) || validatorId < 1) {
          throw new ValidationError('Invalid validator ID');
        }
        authService.deleteValidator(validatorId);
        res.status(200).json({ message: 'Validator account removed' });
      } catch (error) {
        next(error);
      }
    });
  }

  return router;
}

