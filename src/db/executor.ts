/**
 * The smallest surface the app needs from a SQLite connection. op-sqlite implements it on
 * device; node:sqlite implements it in Jest. Keeping this narrow is what lets the schema,
 * migrations and queries be tested without a phone.
 */
export type SqlValue = string | number | null | Uint8Array;

export interface SqlExecutor {
  /** Run one statement and return rows as positional arrays (column order of the SELECT). */
  query(sql: string, params: readonly SqlValue[]): Promise<SqlValue[][]>;
  /** Run a single statement with no parameters and no results (PRAGMA, BEGIN, COMMIT). */
  exec(sql: string): Promise<void>;
}
