import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../sql/migrations');

export async function runMigrations({
  connection,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  logger = console,
} = {}) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      filename VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_schema_migrations_filename (filename)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const entries = await fs.readdir(migrationsDir);
  const files = entries.filter((name) => name.endsWith('.sql')).sort();

  const [appliedRows] = await connection.query('SELECT filename FROM schema_migrations');
  const appliedSet = new Set(appliedRows.map((row) => row.filename));

  const applied = [];
  const skipped = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) {
      skipped.push(filename);
      continue;
    }

    const filePath = path.join(migrationsDir, filename);
    const sql = await fs.readFile(filePath, 'utf8');

    if (sql.trim()) {
      await connection.query(sql);
    }

    await connection.query('INSERT INTO schema_migrations (filename) VALUES (?)', [filename]);
    applied.push(filename);
    logger.log(`Applied migration: ${filename}`);
  }

  if (applied.length === 0) {
    logger.log('No pending migrations.');
  }

  return { applied, skipped };
}

async function main() {
  const { env } = await import('../config/env.js');
  const connection = await mysql.createConnection({
    host: env.db.host,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    multipleStatements: true,
  });

  try {
    await runMigrations({ connection });
  } finally {
    await connection.end();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
