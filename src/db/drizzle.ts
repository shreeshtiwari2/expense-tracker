import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';

import type { SqlExecutor, SqlValue } from './executor';
import * as schema from './schema';

export type AppDatabase = SqliteRemoteDatabase<typeof schema>;

/**
 * Drizzle's op-sqlite driver (0.45 and the 1.0 RC) calls `executeAsync`/`executeRawAsync`,
 * which op-sqlite 19 removed. The generic sqlite-proxy driver only needs a callback, so the
 * app talks to op-sqlite through `SqlExecutor` instead. See DECISIONS.md D-004.
 */
export function createDrizzle(executor: SqlExecutor): AppDatabase {
  return drizzle(
    async (sql, params, method) => {
      const rows = await executor.query(sql, params as SqlValue[]);
      if (method === 'get') {
        // sqlite-proxy expects the single row itself, or undefined when there is none.
        return { rows: rows[0] as SqlValue[] };
      }
      return { rows };
    },
    { schema },
  );
}
