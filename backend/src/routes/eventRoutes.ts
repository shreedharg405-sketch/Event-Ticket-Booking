import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import {
  requireAdmin,
  type AuthenticatedRequest
} from '../middleware/authMiddleware';
import type { BookingService } from '../services/bookingService';
import type { EventService } from '../services/eventService';

function parseIdParam(rawId: string | string[] | undefined, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return parsed;
}

export function createEventRouter(
  eventService: EventService,
  bookingService: BookingService,
  authenticate: RequestHandler
): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/', (req: AuthenticatedRequest, res, next) => {
    try {
      const includePast =
        req.query.includePast === 'true' && req.user?.role === 'admin';
      const events = eventService.getUpcomingEvents(includePast);
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  });

  // Must be registered before /:id routes so "search" is not parsed as an ID
  router.get('/search', (req: AuthenticatedRequest, res, next) => {
    try {
      const events = eventService.searchEvents({
        name: req.query.name,
        venue: req.query.venue,
        category: req.query.category,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
        minPrice: req.query.minPrice,
        maxPrice: req.query.maxPrice,
        includePast: req.query.includePast === 'true' && req.user?.role === 'admin'
      });
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAdmin, (req, res, next) => {
    try {
      const event = eventService.createEvent(req.body);
      res.status(201).json({ event });
    } catch (error) {
      next(error);
    }
  });

  router.put('/:id', requireAdmin, (req, res, next) => {
    try {
      const id = parseIdParam(req.params.id, 'event ID');
      const event = eventService.updateEvent(id, req.body);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', requireAdmin, (req, res, next) => {
    try {
      const id = parseIdParam(req.params.id, 'event ID');
      eventService.deleteEvent(id);
      res.status(200).json({ message: 'Event deleted successfully' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/book', (req: AuthenticatedRequest, res, next) => {
    try {
      const eventId = parseIdParam(req.params.id, 'event ID');
      const result = bookingService.bookTickets(
        req.user!.userId,
        eventId,
        req.body?.tickets
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/add-seats', requireAdmin, (req, res, next) => {
    try {
      const eventId = parseIdParam(req.params.id, 'event ID');
      const event = eventService.addSeats(eventId, req.body?.seats);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

