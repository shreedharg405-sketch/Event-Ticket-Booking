import type { NextFunction, RequestHandler, Response } from 'express';
import { ValidationError } from '../domain/errors';
import type { IdempotencyService } from '../services/idempotencyService';
import { logger } from '../utils/logger';
import type { AuthenticatedRequest } from './authMiddleware';
import type { CorrelatedRequest } from './correlationMiddleware';

export interface IdempotentRequest extends AuthenticatedRequest, CorrelatedRequest {
  idempotencyKey?: string;
  idempotencyRecordId?: string;
}

export function createIdempotencyMiddleware(
  idempotencyService: IdempotencyService
): RequestHandler {
  return (req: IdempotentRequest, res: Response, next: NextFunction): void => {
    const rawKey = req.header('idempotency-key');
    if (rawKey === undefined) {
      next();
      return;
    }

    const idempotencyKey = rawKey.trim();
    if (!idempotencyKey) {
      next(new ValidationError('Idempotency-Key header cannot be empty when provided'));
      return;
    }
    if (idempotencyKey.length > 255) {
      next(new ValidationError('Idempotency-Key exceeds maximum length of 255 characters'));
      return;
    }

    const userId = req.user?.userId ?? null;
    const scopeKey = userId !== null ? `user:${userId}` : `anon:${req.ip || 'anonymous'}`;
    const method = req.method.toUpperCase();
    const path = req.originalUrl.split('?')[0];

    req.idempotencyKey = idempotencyKey;

    try {
      const result = idempotencyService.beginRequest({
        userId,
        scopeKey,
        idempotencyKey,
        method,
        path,
        body: req.body,
        correlationId: req.correlationId
      });

      if (result.action === 'replay') {
        res.setHeader('X-Idempotency-Replayed', 'true');
        res.status(result.statusCode).json(result.body);
        return;
      }

      const recordId = result.recordId;
      req.idempotencyRecordId = recordId;

      let finalized = false;
      const originalJson = res.json.bind(res);

      res.json = ((body: unknown) => {
        if (!finalized) {
          finalized = true;
          try {
            if (res.statusCode >= 500) {
              idempotencyService.abandonProcessing(recordId);
            } else if (res.statusCode >= 400) {
              idempotencyService.failRequest(recordId, res.statusCode, body);
            } else {
              idempotencyService.completeRequest(recordId, res.statusCode, body);
            }
          } catch (persistErr) {
            logger.error('Failed to persist idempotency response state', {
              correlationId: req.correlationId,
              idempotencyKey,
              userId: userId ?? undefined,
              error: persistErr instanceof Error ? persistErr.message : String(persistErr)
            });
          }
        }
        return originalJson(body);
      }) as Response['json'];

      res.on('close', () => {
        if (!finalized && !res.writableEnded) {
          finalized = true;
          idempotencyService.abandonProcessing(recordId);
        }
      });

      next();
    } catch (error) {
      next(error);
    }
  };
}

