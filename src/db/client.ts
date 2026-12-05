import { isSQLCipher, open, type DB } from '@op-engineering/op-sqlite';

import { createDrizzle, type AppDatabase } from './drizzle';
import type { SqlExecutor, SqlValue } from './executor';
import { migrate } from './migrate';
import bundle from './migrations/migrations';

export const DB_NAME = 'expense-tracker.db';

export class DatabaseUndecryptableError extends Error {
  constructor() {
    super('The database exists but cannot be decrypted with the stored key.');
    this.name = 'DatabaseUndecryptableError';
  }
}

export interface OpenDatabase {
  db: AppDatabase;
  executor: SqlExecutor;
  cipherVersion: string;
  close(): void;
  /** Closes the connection and deletes the database file and its WAL/SHM side files. */
  destroy(): void;
}

function toExecutor(conn: DB): SqlExecutor {
  return {
    async query(sql, params) {
      const result = await conn.executeRaw(sql, params as SqlValue[]);
      return result.rawRows as SqlValue[][];
    },
    async exec(sql) {
      await conn.execute(sql);
    },
  };
}

/**
 * Opens the SQLCipher database with a raw key, verifies encryption is really active, then
 * migrates. Fails closed: if the native build is not SQLCipher, the app refuses to store data
 * rather than writing plaintext.
 */
export async function openEncryptedDatabase(rawKey: string): Promise<OpenDatabase> {
  if (!isSQLCipher()) {
    throw new Error('Native build is not SQLCipher. Refusing to open an unencrypted database.');
  }
  const conn = open({ name: DB_NAME, encryptionKey: rawKey });
  const executor = toExecutor(conn);

  let cipherVersion: string;
  try {
    const rows = await executor.query('PRAGMA cipher_version', []);
    cipherVersion = String(rows[0]?.[0] ?? '');
    // Touching the schema is what makes SQLCipher actually check the key.
    await executor.query('SELECT count(*) FROM sqlite_master', []);
  } catch {
    conn.close();
    throw new DatabaseUndecryptableError();
  }
  if (cipherVersion === '') {
    conn.close();
    throw new Error('SQLCipher did not report a cipher version. Refusing to continue.');
  }

  await executor.exec('PRAGMA foreign_keys = ON');
  await executor.exec('PRAGMA journal_mode = WAL');
  await migrate(executor, bundle);

  return {
    db: createDrizzle(executor),
    executor,
    cipherVersion,
    close: () => conn.close(),
    destroy: () => {
      conn.delete();
    },
  };
}
