import { pool } from '../config/db.js';

export function createUserRepository(db = pool) {
  return {
    async findById(id) {
      const [rows] = await db.query(
        'SELECT id, email, name, auth_provider, provider_user_id, created_at FROM users WHERE id = ? LIMIT 1',
        [id]
      );
      return rows[0] || null;
    },

    async findByEmail(email) {
      const [rows] = await db.query(
        'SELECT id, email, name, auth_provider, provider_user_id, created_at FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      return rows[0] || null;
    },

    async createGoogleUser({ email, name, providerUserId }) {
      const [result] = await db.query(
        `INSERT INTO users (email, name, auth_provider, provider_user_id)
         VALUES (?, ?, 'google', ?)`,
        [email, name || null, providerUserId || null]
      );
      return this.findById(result.insertId);
    },
  };
}