import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import {
  requireValidatorOrAdmin,
  type AuthenticatedRequest
} from '../middleware/authMiddleware';
import type { TicketService } from '../services/ticketService';

function parseIdParam(rawId: string | string[] | undefined, label: string): number {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return parsed;
}

export function createTicketRouter(
  ticketService: TicketService,
  authenticate: RequestHandler
): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/me', (req: AuthenticatedRequest, res, next) => {
    try {
      const tickets = ticketService.getUserTickets(req.user!.userId);
      res.status(200).json({ tickets });
    } catch (error) {
      next(error);
    }
  });

  router.post('/validate', requireValidatorOrAdmin, (req, res, next) => {
    try {
      const result = ticketService.validateTicket(String(req.body?.ticketCode || ''));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', (req: AuthenticatedRequest, res, next) => {
    try {
      const ticketId = parseIdParam(req.params.id, 'ticket ID');
      const ticket = ticketService.getTicketById(
        req.user!.userId,
        req.user!.role,
        ticketId
      );
      res.status(200).json({ ticket });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/check-in', requireValidatorOrAdmin, (req, res, next) => {
    try {
      const ticketId = parseIdParam(req.params.id, 'ticket ID');
      const ticket = ticketService.checkInTicket(ticketId);
      res.status(200).json({ ticket });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

