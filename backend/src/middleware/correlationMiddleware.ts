import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface CorrelatedRequest extends Request {
  correlationId?: string;
}

export function correlationMiddleware(
  req: CorrelatedRequest,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.header('x-request-id')?.trim();
  const correlationId = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);
  next();
}

