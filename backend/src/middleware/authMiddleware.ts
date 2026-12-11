import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../domain/errors';
import type { AuthTokenPayload } from '../domain/types';
import type { AuthService } from '../services/authService';

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export function createAuthMiddleware(authService: AuthService) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new UnauthorizedError('Authorization token is required'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Authorization token is required'));
      return;
    }

    try {
      req.user = authService.verifyToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAdmin(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    next(new UnauthorizedError('Authentication required'));
    return;
  }

  if (req.user.role !== 'admin') {
    next(new ForbiddenError('Admin privileges are required for this action'));
    return;
  }

  next();
}

