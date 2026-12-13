import { Router, type RequestHandler } from 'express';
import { NotFoundError } from '../domain/errors';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { IUserRepository } from '../repositories/interfaces';
import type { AuthService } from '../services/authService';

export function createAuthRouter(
  authService: AuthService,
  userRepository?: IUserRepository,
  authenticate?: RequestHandler,
  idempotencyMiddleware?: RequestHandler
): Router {
  const router = Router();
  const withIdempotency: RequestHandler =
    idempotencyMiddleware ?? ((_req, _res, next) => next());

  router.post('/register', withIdempotency, async (req, res, next) => {
    try {
      const result = await authService.register(req.body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const result = await authService.login(req.body);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/forgot-password', async (req, res, next) => {
    try {
      const result = await authService.requestPasswordReset(req.body?.email);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/reset-password', async (req, res, next) => {
    try {
      const result = await authService.resetPasswordWithCode({
        email: req.body?.email,
        code: req.body?.code,
        newPassword: req.body?.newPassword
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  if (authenticate && userRepository) {
    router.get('/me', authenticate, (req: AuthenticatedRequest, res, next) => {
      try {
        const user = userRepository.findById(req.user!.userId);
        if (!user) {
          throw new NotFoundError('User not found');
        }
        res.status(200).json({
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            createdAt: user.createdAt
          }
        });
      } catch (error) {
        next(error);
      }
    });
  }

  return router;
}
