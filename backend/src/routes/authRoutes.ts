import { Router, type RequestHandler } from 'express';
import { NotFoundError } from '../domain/errors';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { IUserRepository } from '../repositories/interfaces';
import type { AuthService } from '../services/authService';

export function createAuthRouter(
  authService: AuthService,
  userRepository?: IUserRepository,
  authenticate?: RequestHandler
): Router {
  const router = Router();

  router.post('/register', async (req, res, next) => {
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
