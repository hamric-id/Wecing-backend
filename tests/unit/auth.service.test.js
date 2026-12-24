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
      avatar_url: 'https://example.com/avatar.png',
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
      avatarUrl: 'https://example.com/avatar.png',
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
      avatarUrl: 'https://example.com/avatar.png',
      providerUserId: 'google-123',
    });
    expect(session.user).toEqual({
      id: 1,
      email: 'newuser@gmail.com',
      name: 'New User',
      avatarUrl: 'https://example.com/avatar.png',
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
      findById: vi.fn().mockResolvedValue({
        id: 1,
        email: 'user@gmail.com',
        name: 'User',
        avatar_url: 'https://example.com/user.png',
      }),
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
    expect(rotated.user).toEqual({
      id: 1,
      email: 'user@gmail.com',
      name: 'User',
      avatarUrl: 'https://example.com/user.png',
    });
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

  it('returns id, email, name, and avatarUrl for getCurrentUser', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 1,
        email: 'user@gmail.com',
        name: 'User Name',
        avatar_url: 'https://example.com/avatar.png',
        auth_provider: 'google',
        provider_user_id: 'sub-1',
        created_at: '2026-12-13T00:00:00.000Z',
      }),
      findByEmail: vi.fn(),
      createGoogleUser: vi.fn(),
    };
    const refreshTokenRepo = {
      create: vi.fn(),
      findActiveByTokenHash: vi.fn(),
      revokeByTokenHash: vi.fn(),
      revokeAllForUser: vi.fn(),
    };

    const service = createAuthService({
      userRepo,
      refreshTokenRepo,
      config: testConfig,
    });

    const user = await service.getCurrentUser(1);

    expect(userRepo.findById).toHaveBeenCalledWith(1);
    expect(user).toEqual({
      id: 1,
      email: 'user@gmail.com',
      name: 'User Name',
      avatarUrl: 'https://example.com/avatar.png',
    });
  });

  it('throws 401 when getCurrentUser cannot find the user', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(null),
      findByEmail: vi.fn(),
      createGoogleUser: vi.fn(),
    };
    const refreshTokenRepo = {
      create: vi.fn(),
      findActiveByTokenHash: vi.fn(),
      revokeByTokenHash: vi.fn(),
      revokeAllForUser: vi.fn(),
    };

    const service = createAuthService({
      userRepo,
      refreshTokenRepo,
      config: testConfig,
    });

    await expect(service.getCurrentUser(999)).rejects.toMatchObject({
      statusCode: 401,
      message: 'User account not found',
    });
  });
});