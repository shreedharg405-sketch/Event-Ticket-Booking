import type { NextFunction, Response } from 'express';
import { AppError } from '../domain/errors';
import { logger } from '../utils/logger';
import type { IdempotentRequest } from './idempotencyMiddleware';

export function errorHandler(
  err: unknown,
  req: IdempotentRequest,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    logger.warn('Request failed with domain error', {
      correlationId: req.correlationId,
      idempotencyKey: req.idempotencyKey,
      userId: req.user?.userId,
      method: req.method,
      path: req.originalUrl,
      statusCode: err.statusCode,
      error: err.message
    });
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request body' });
    return;
  }

  logger.error('Unexpected unhandled error', {
    correlationId: req.correlationId,
    idempotencyKey: req.idempotencyKey,
    userId: req.user?.userId,
    method: req.method,
    path: req.originalUrl,
    error: err instanceof Error ? err.stack ?? err.message : String(err)
  });
  res.status(500).json({ error: 'Internal server error' });
}

