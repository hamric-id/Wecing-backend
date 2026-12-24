import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { createUserRepository } from '../repositories/user.repository.js';
import { createRefreshTokenRepository } from '../repositories/refreshToken.repository.js';

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf.toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function signAccessToken(payload, secret, expiresInSec = 900) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: nowSec,
      exp: nowSec + expiresInSec,
    })
  );
  const signingInput = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${sig}`;
}

export function verifyAccessToken(token, secret) {
  if (!token || typeof token !== 'string') {
    throw new AppError(401, 'Missing access token');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'Invalid access token format');
  }

  const [header, body, sig] = parts;
  const signingInput = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AppError(401, 'Invalid access token signature');
  }

  const decoded = JSON.parse(base64UrlDecode(body));
  const nowSec = Math.floor(Date.now() / 1000);
  if (!decoded.exp || decoded.exp <= nowSec) {
    throw new AppError(401, 'Access token expired');
  }

  return decoded;
}

export function createAuthService({
  userRepo = createUserRepository(),
  refreshTokenRepo = createRefreshTokenRepository(),
  googleVerifier,
  config = env.auth,
  now = () => new Date(),
} = {}) {
  function formatUser(user) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatar_url ?? null,
    };
  }

  async function issueSessionTokens(user) {
    const accessToken = signAccessToken(
      { sub: user.id, email: user.email },
      config.accessTokenSecret,
      15 * 60
    );

    const rawRefreshToken = crypto.randomBytes(48).toString('base64url');
    const tokenHash = hashToken(rawRefreshToken);
    const expiresAt = new Date(now().getTime() + 30 * 24 * 60 * 60 * 1000);

    await refreshTokenRepo.create({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 900,
      user: formatUser(user),
    };
  }

  return {
    async loginWithGoogle(idToken) {
      if (!idToken || typeof idToken !== 'string') {
        throw new AppError(400, 'idToken is required');
      }
      if (!googleVerifier) {
        throw new AppError(500, 'Google verifier is not configured');
      }

      const googleProfile = await googleVerifier(idToken);
      if (!googleProfile?.email) {
        throw new AppError(401, 'Invalid Google token');
      }

      let user = await userRepo.findByEmail(googleProfile.email);
      if (!user) {
        user = await userRepo.createGoogleUser({
          email: googleProfile.email,
          name: googleProfile.name || null,
          avatarUrl: googleProfile.avatarUrl || null,
          providerUserId: googleProfile.sub || null,
        });
      }

      return issueSessionTokens(user);
    },

    async refreshSession(rawRefreshToken) {
      if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
        throw new AppError(400, 'refreshToken is required');
      }

      const tokenHash = hashToken(rawRefreshToken);
      const storedToken = await refreshTokenRepo.findActiveByTokenHash(tokenHash);
      if (!storedToken) {
        throw new AppError(401, 'Invalid or expired refresh token');
      }

      const user = await userRepo.findById(storedToken.user_id);
      if (!user) {
        throw new AppError(401, 'User account not found');
      }

      // Rotate refresh token: revoke old one and issue a new pair
      await refreshTokenRepo.revokeByTokenHash(tokenHash);
      return issueSessionTokens(user);
    },

    async logout(rawRefreshToken) {
      if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
        throw new AppError(400, 'refreshToken is required');
      }

      const tokenHash = hashToken(rawRefreshToken);
      await refreshTokenRepo.revokeByTokenHash(tokenHash);
      return { loggedOut: true };
    },

    async getCurrentUser(userId) {
      if (!userId) {
        throw new AppError(401, 'Invalid access token');
      }

      const user = await userRepo.findById(userId);
      if (!user) {
        throw new AppError(401, 'User account not found');
      }

      return formatUser(user);
    },
  };
}