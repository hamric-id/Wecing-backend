import { createAuthService } from '../services/auth.service.js';
import { verifyGoogleIdToken } from '../services/googleVerifier.js';

export function createAuthController(authService = createAuthService({ googleVerifier: verifyGoogleIdToken })) {
  return {
    async googleLogin(req, res, next) {
      try {
        const { idToken } = req.body || {};
        const session = await authService.loginWithGoogle(idToken);
        res.status(200).json(session);
      } catch (err) {
        next(err);
      }
    },

    async refresh(req, res, next) {
      try {
        const { refreshToken } = req.body || {};
        const session = await authService.refreshSession(refreshToken);
        res.status(200).json(session);
      } catch (err) {
        next(err);
      }
    },

    async logout(req, res, next) {
      try {
        const { refreshToken } = req.body || {};
        const result = await authService.logout(refreshToken);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async me(req, res, next) {
      try {
        const user = await authService.getCurrentUser(req.user.id);
        res.status(200).json({ user });
      } catch (err) {
        next(err);
      }
    },
  };
}