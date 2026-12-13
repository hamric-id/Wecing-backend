import { pool } from '../config/db.js';

export function createRefreshTokenRepository(db = pool) {
  return {
    async create({ userId, tokenHash, expiresAt }) {
      const [result] = await db.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked)
         VALUES (?, ?, ?, FALSE)`,
        [userId, tokenHash, expiresAt]
      );
      return { id: result.insertId, userId, expiresAt, revoked: false };
    },

    async findActiveByTokenHash(tokenHash) {
      const [rows] = await db.query(
        `SELECT id, user_id, token_hash, expires_at, revoked, created_at
         FROM refresh_tokens
         WHERE token_hash = ?
           AND revoked = FALSE
           AND expires_at > NOW()
         LIMIT 1`,
        [tokenHash]
      );
      return rows[0] || null;
    },

    async revokeByTokenHash(tokenHash) {
      const [result] = await db.query(
        'UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = ?',
        [tokenHash]
      );
      return result.affectedRows > 0;
    },

    async revokeAllForUser(userId) {
      const [result] = await db.query(
        'UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ?',
        [userId]
      );
      return result.affectedRows;
    },
  };
}