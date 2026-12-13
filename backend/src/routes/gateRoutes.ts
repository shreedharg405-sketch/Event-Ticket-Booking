import { Router, type RequestHandler } from 'express';
import { ValidationError } from '../domain/errors';
import {
  requireValidatorOrAdmin,
  type AuthenticatedRequest
} from '../middleware/authMiddleware';
import type { IdempotentRequest } from '../middleware/idempotencyMiddleware';
import type { GateValidatorService } from '../services/gateValidatorService';

export function createGateRouter(
  gateValidatorService: GateValidatorService,
  authenticate: RequestHandler,
  idempotencyMiddleware?: RequestHandler
): Router {
  const router = Router();
  const withIdempotency: RequestHandler =
    idempotencyMiddleware ?? ((_req, _res, next) => next());

  router.use(authenticate);

  router.post(
    '/validate',
    requireValidatorOrAdmin,
    withIdempotency,
    (req: IdempotentRequest & AuthenticatedRequest, res, next) => {
      try {
        const qrToken = req.body?.qrToken;
        if (typeof qrToken !== 'string' || !qrToken.trim()) {
          throw new ValidationError('qrToken is required');
        }

        const expectedEventIdRaw = req.body?.eventId;
        let expectedEventId: number | undefined;
        if (expectedEventIdRaw !== undefined && expectedEventIdRaw !== null && expectedEventIdRaw !== '') {
          const parsed = Number(expectedEventIdRaw);
          if (!Number.isInteger(parsed) || parsed < 1) {
            throw new ValidationError('Invalid eventId filter');
          }
          expectedEventId = parsed;
        }

        const gateId =
          typeof req.body?.gateId === 'string' ? req.body.gateId : 'GATE-01';

        const result = gateValidatorService.validateGateScan({
          qrToken,
          gateId,
          validatorUserId: req.user!.userId,
          expectedEventId,
          correlationId: req.correlationId
        });

        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/validate/group-admit',
    requireValidatorOrAdmin,
    withIdempotency,
    (req: IdempotentRequest & AuthenticatedRequest, res, next) => {
      try {
        const qrToken = req.body?.qrToken;
        if (typeof qrToken !== 'string' || !qrToken.trim()) {
          throw new ValidationError('qrToken is required');
        }

        const seatLabels = req.body?.seatLabels;
        if (!Array.isArray(seatLabels) || seatLabels.length === 0) {
          throw new ValidationError('seatLabels array is required');
        }

        const expectedEventIdRaw = req.body?.eventId;
        let expectedEventId: number | undefined;
        if (
          expectedEventIdRaw !== undefined &&
          expectedEventIdRaw !== null &&
          expectedEventIdRaw !== ''
        ) {
          const parsed = Number(expectedEventIdRaw);
          if (!Number.isInteger(parsed) || parsed < 1) {
            throw new ValidationError('Invalid eventId filter');
          }
          expectedEventId = parsed;
        }

        const gateId =
          typeof req.body?.gateId === 'string' ? req.body.gateId : 'GATE-01';

        const result = gateValidatorService.admitGroupSeats({
          qrToken,
          gateId,
          seatLabels: seatLabels.map((s: unknown) => String(s)),
          validatorUserId: req.user!.userId,
          expectedEventId,
          correlationId: req.correlationId
        });

        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

