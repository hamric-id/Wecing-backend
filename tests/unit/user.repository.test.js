import { describe, it, expect, vi } from 'vitest';
import { createUserRepository } from '../../src/repositories/user.repository.js';

describe('UserRepository', () => {
  it('finds a user by email using parameterized query', async () => {
    const mockRow = {
      id: 7,
      email: 'hamzah@example.com',
      name: 'Hamzah',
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
});