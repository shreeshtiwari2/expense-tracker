/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import type { SqlExecutor, SqlValue } from '@/db/executor';

/** Test-only executor over Node's built-in SQLite (plain SQLite, not SQLCipher). */
export function createNodeSqliteExecutor(): SqlExecutor & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    async query(sql, params) {
      const stmt = raw.prepare(sql);
      if (stmt.columns().length === 0) {
        stmt.run(...(params as SqlValue[]));
        return [];
      }
      stmt.setReturnArrays(true);
      return stmt.all(...(params as SqlValue[])) as unknown as SqlValue[][];
    },
    async exec(sql) {
      raw.exec(sql);
    },
  };
}
