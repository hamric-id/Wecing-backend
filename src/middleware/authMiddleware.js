import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';
import { verifyAccessToken } from '../services/auth.service.js';

export function createAuthMiddleware(secret = env.auth.accessTokenSecret) {
  return function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      const [scheme, token] = authHeader.split(' ');

      if (scheme !== 'Bearer' || !token) {
        throw new AppError(401, 'Authorization Bearer token required');
      }

      const decoded = verifyAccessToken(token, secret);
      req.user = {
        id: decoded.sub,
        email: decoded.email,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}