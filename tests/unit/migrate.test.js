import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { runMigrations } from '../../src/db/migrate.js';

describe('runMigrations', () => {
  const tempDirs = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function createTempMigrations(files) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wecing-migrations-'));
    tempDirs.push(dir);
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), content, 'utf8');
    }
    return dir;
  }

  it('applies only pending .sql migrations in sorted order and records them', async () => {
    const dir = await createTempMigrations({
      '002_second.sql': 'ALTER TABLE users ADD COLUMN b VARCHAR(10);',
      '001_first.sql': 'ALTER TABLE users ADD COLUMN a VARCHAR(10);',
      '003_third.sql': 'ALTER TABLE users ADD COLUMN c VARCHAR(10);',
      'README.txt': 'ignore me',
    });

    const connection = {
      query: vi.fn().mockImplementation(async (sql) => {
        if (sql.startsWith('SELECT filename FROM schema_migrations')) {
          return [[{ filename: '001_first.sql' }]];
        }
        return [{}];
      }),
    };
    const logger = { log: vi.fn() };

    const result = await runMigrations({
      connection,
      migrationsDir: dir,
      logger,
    });

    expect(result).toEqual({
      applied: ['002_second.sql', '003_third.sql'],
      skipped: ['001_first.sql'],
    });

    const calls = connection.query.mock.calls;
    expect(calls[0][0]).toContain('CREATE TABLE IF NOT EXISTS schema_migrations');
    expect(calls[2]).toEqual(['ALTER TABLE users ADD COLUMN b VARCHAR(10);']);
    expect(calls[3]).toEqual(['INSERT INTO schema_migrations (filename) VALUES (?)', ['002_second.sql']]);
    expect(calls[4]).toEqual(['ALTER TABLE users ADD COLUMN c VARCHAR(10);']);
    expect(calls[5]).toEqual(['INSERT INTO schema_migrations (filename) VALUES (?)', ['003_third.sql']]);
  });

  it('logs when there are no pending migrations', async () => {
    const dir = await createTempMigrations({
      '001_first.sql': 'SELECT 1;',
    });

    const connection = {
      query: vi.fn().mockImplementation(async (sql) => {
        if (sql.startsWith('SELECT filename FROM schema_migrations')) {
          return [[{ filename: '001_first.sql' }]];
        }
        return [{}];
      }),
    };
    const logger = { log: vi.fn() };

    const result = await runMigrations({
      connection,
      migrationsDir: dir,
      logger,
    });

    expect(result).toEqual({ applied: [], skipped: ['001_first.sql'] });
    expect(logger.log).toHaveBeenCalledWith('No pending migrations.');
  });
});
