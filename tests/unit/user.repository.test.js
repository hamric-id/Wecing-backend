import { describe, it, expect, vi } from 'vitest';
import { createUserRepository } from '../../src/repositories/user.repository.js';

describe('UserRepository', () => {
  it('finds a user by email using parameterized query', async () => {
    const mockRow = {
      id: 7,
      email: 'hamzah@example.com',
      name: 'Hamzah',
      avatar_url: 'https://example.com/avatar.png',
      auth_provider: 'google',
      provider_user_id: 'sub-123',
      created_at: '2026-12-13T00:00:00.000Z',
    };
    const fakeDb = {
      query: vi.fn().mockResolvedValue([[mockRow]]),
    };

    const repo = createUserRepository(fakeDb);
    const user = await repo.findByEmail('hamzah@example.com');

    expect(fakeDb.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE email = ?'),
      ['hamzah@example.com']
    );
    expect(user).toEqual(mockRow);
  });

  it('returns null when no user matches', async () => {
    const fakeDb = {
      query: vi.fn().mockResolvedValue([[]]),
    };

    const repo = createUserRepository(fakeDb);
    const user = await repo.findByEmail('missing@example.com');

    expect(user).toBeNull();
  });

  it('inserts avatar_url when creating a Google user', async () => {
    const createdRow = {
      id: 8,
      email: 'new@example.com',
      name: 'New User',
      avatar_url: 'https://example.com/new.png',
      auth_provider: 'google',
      provider_user_id: 'sub-456',
      created_at: '2026-12-13T00:00:00.000Z',
    };
    const fakeDb = {
      query: vi
        .fn()
        .mockResolvedValueOnce([{ insertId: 8 }])
        .mockResolvedValueOnce([[createdRow]]),
    };

    const repo = createUserRepository(fakeDb);
    const user = await repo.createGoogleUser({
      email: 'new@example.com',
      name: 'New User',
      avatarUrl: 'https://example.com/new.png',
      providerUserId: 'sub-456',
    });

    expect(fakeDb.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('INSERT INTO users (email, name, avatar_url, auth_provider, provider_user_id)'),
      ['new@example.com', 'New User', 'https://example.com/new.png', 'sub-456']
    );
    expect(user).toEqual(createdRow);
  });
});