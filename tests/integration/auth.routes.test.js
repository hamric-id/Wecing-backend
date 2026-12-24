import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createAuthService } from '../../src/services/auth.service.js';
import { createAuthController } from '../../src/controllers/auth.controller.js';
import { createAuthRouter } from '../../src/routes/auth.routes.js';
import { createAuthMiddleware } from '../../src/middleware/authMiddleware.js';

function createTestApp() {
  const users = [];
  const tokens = [];

  const userRepo = {
    async findById(id) {
      return users.find((u) => u.id === id) || null;
    },
    async findByEmail(email) {
      return users.find((u) => u.email === email) || null;
    },
    async createGoogleUser({ email, name, avatarUrl, providerUserId }) {
      const user = {
        id: users.length + 1,
        email,
        name: name || null,
        avatar_url: avatarUrl || null,
        auth_provider: 'google',
        provider_user_id: providerUserId || null,
      };
      users.push(user);
      return user;
    },
  };

  const refreshTokenRepo = {
    async create({ userId, tokenHash, expiresAt }) {
      const record = {
        id: tokens.length + 1,
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
        revoked: false,
      };
      tokens.push(record);
      return record;
    },
    async findActiveByTokenHash(tokenHash) {
      return (
        tokens.find(
          (t) => t.token_hash === tokenHash && !t.revoked && new Date(t.expires_at) > new Date()
        ) || null
      );
    },
    async revokeByTokenHash(tokenHash) {
      const found = tokens.find((t) => t.token_hash === tokenHash);
      if (!found) return false;
      found.revoked = true;
      return true;
    },
    async revokeAllForUser(userId) {
      let count = 0;
      for (const t of tokens) {
        if (t.user_id === userId && !t.revoked) {
          t.revoked = true;
          count += 1;
        }
      }
      return count;
    },
  };

  const googleVerifier = async (idToken) => {
    if (idToken === 'valid-google-token') {
      return {
        email: 'mobile@gmail.com',
        name: 'Mobile Dev',
        avatarUrl: 'https://example.com/mobile.png',
        sub: 'sub-999',
      };
    }
    return null;
  };

  const config = {
    accessTokenSecret: 'integration-access-secret',
    refreshTokenSecret: 'integration-refresh-secret',
  };

  const authService = createAuthService({
    userRepo,
    refreshTokenRepo,
    googleVerifier,
    config,
  });

  const authController = createAuthController(authService);
  const requireAuth = createAuthMiddleware(config.accessTokenSecret);
  const authRouter = createAuthRouter({ authController, requireAuth });

  return { app: createApp({ authRouter }), users };
}

describe('Auth Routes Integration', () => {
  it('logs in via Google, accesses /api/auth/me, refreshes token, and logs out', async () => {
    const { app: testApp } = createTestApp();

    // 1. Login
    const loginRes = await request(testApp)
      .post('/api/auth/google')
      .send({ idToken: 'valid-google-token' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();
    expect(loginRes.body.refreshToken).toBeTruthy();
    expect(loginRes.body.user).toEqual({
      id: loginRes.body.user.id,
      email: 'mobile@gmail.com',
      name: 'Mobile Dev',
      avatarUrl: 'https://example.com/mobile.png',
    });

    // 2. Protected route with Bearer access token
    const meRes = await request(testApp)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user).toEqual({
      id: loginRes.body.user.id,
      email: 'mobile@gmail.com',
      name: 'Mobile Dev',
      avatarUrl: 'https://example.com/mobile.png',
    });

    // 3. Refresh session
    const refreshRes = await request(testApp)
      .post('/api/auth/refresh')
      .send({ refreshToken: loginRes.body.refreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(loginRes.body.refreshToken);
    expect(refreshRes.body.user).toEqual({
      id: loginRes.body.user.id,
      email: 'mobile@gmail.com',
      name: 'Mobile Dev',
      avatarUrl: 'https://example.com/mobile.png',
    });

    // 4. Logout revokes new refresh token
    const logoutRes = await request(testApp)
      .post('/api/auth/logout')
      .send({ refreshToken: refreshRes.body.refreshToken });

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body).toEqual({ loggedOut: true });

    // 5. Using revoked refresh token fails with 401
    const afterLogoutRefresh = await request(testApp)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshRes.body.refreshToken });

    expect(afterLogoutRefresh.status).toBe(401);
  });

  it('rejects /api/auth/me without a Bearer token', async () => {
    const { app: testApp } = createTestApp();
    const res = await request(testApp).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects /api/auth/me with 401 when user no longer exists', async () => {
    const { app: testApp, users } = createTestApp();

    const loginRes = await request(testApp)
      .post('/api/auth/google')
      .send({ idToken: 'valid-google-token' });

    users.length = 0;

    const meRes = await request(testApp)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);

    expect(meRes.status).toBe(401);
    expect(meRes.body).toEqual({ error: 'User account not found' });
  });
});