import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

export function createAuthRouter({
  authController = createAuthController(),
  requireAuth = createAuthMiddleware(),
} = {}) {
  const router = Router();

  router.post('/google', authController.googleLogin);
  router.post('/refresh', authController.refresh);
  router.post('/logout', authController.logout);
  router.get('/me', requireAuth, authController.me);

  return router;
}