import { describe, it, expect, vi } from 'vitest';
import { createAuthService, hashToken } from '../../src/services/auth.service.js';

describe('AuthService', () => {
  const testConfig = {
    accessTokenSecret: 'test-access-secret',
    refreshTokenSecret: 'test-refresh-secret',
  };

  it('creates a new user on first Google login and stores hashed refresh token', async () => {
    const createdUser = {
      id: 1,
      email: 'newuser@gmail.com',
      name: 'New User',
    };

    const userRepo = {
      findById: vi.fn(),
      findByEmail: vi.fn().mockResolvedValue(null),
      createGoogleUser: vi.fn().mockResolvedValue(createdUser),
    };

    const refreshTokenRepo = {
      create: vi.fn().mockResolvedValue({ id: 10 }),
      findActiveByTokenHash: vi.fn(),
      revokeByTokenHash: vi.fn(),
      revokeAllForUser: vi.fn(),
    };

    const googleVerifier = vi.fn().mockResolvedValue({
      email: 'newuser@gmail.com',
      name: 'New User',
      sub: 'google-123',
    });

    const service = createAuthService({
      userRepo,
      refreshTokenRepo,
      googleVerifier,
      config: testConfig,
    });

    const session = await service.loginWithGoogle('valid-google-id-token');

    expect(userRepo.createGoogleUser).toHaveBeenCalledWith({
      email: 'newuser@gmail.com',
      name: 'New User',
      providerUserId: 'google-123',
    });
    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();

    const savedHash = refreshTokenRepo.create.mock.calls[0][0].tokenHash;
    expect(savedHash).toBe(hashToken(session.refreshToken));
    expect(savedHash).not.toBe(session.refreshToken);
  });

  it('rotates refresh token on valid refreshSession call', async () => {
    const rawOldToken = 'old-refresh-token-value';
    const userRepo = {
      findById: vi.fn().mockResolvedValue({ id: 1, email: 'user@gmail.com', name: 'User' }),
      findByEmail: vi.fn(),
      createGoogleUser: vi.fn(),
    };

    const refreshTokenRepo = {
      create: vi.fn().mockResolvedValue({ id: 11 }),
      findActiveByTokenHash: vi.fn().mockResolvedValue({
        id: 5,
        user_id: 1,
        token_hash: hashToken(rawOldToken),
      }),
      revokeByTokenHash: vi.fn().mockResolvedValue(true),
      revokeAllForUser: vi.fn(),
    };

    const service = createAuthService({
      userRepo,
      refreshTokenRepo,
      config: testConfig,
    });

    const rotated = await service.refreshSession(rawOldToken);

    expect(refreshTokenRepo.revokeByTokenHash).toHaveBeenCalledWith(hashToken(rawOldToken));
    expect(refreshTokenRepo.create).toHaveBeenCalledOnce();
    expect(rotated.refreshToken).not.toBe(rawOldToken);
  });

  it('revokes refresh token on logout', async () => {
    const userRepo = {
      findById: vi.fn(),
      findByEmail: vi.fn(),
      createGoogleUser: vi.fn(),
    };
    const refreshTokenRepo = {
      create: vi.fn(),
      findActiveByTokenHash: vi.fn(),
      revokeByTokenHash: vi.fn().mockResolvedValue(true),
      revokeAllForUser: vi.fn(),
    };

    const service = createAuthService({
      userRepo,
      refreshTokenRepo,
      config: testConfig,
    });

    const res = await service.logout('some-refresh-token');

    expect(refreshTokenRepo.revokeByTokenHash).toHaveBeenCalledWith(
      hashToken('some-refresh-token')
    );
    expect(res).toEqual({ loggedOut: true });
  });
});