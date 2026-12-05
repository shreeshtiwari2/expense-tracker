import type { SqlExecutor } from './executor';

export interface MigrationBundle {
  journal: { entries: readonly { idx: number; when: number; tag: string; breakpoints: boolean }[] };
  migrations: Readonly<Record<string, string>>;
}

const MIGRATIONS_TABLE = '__app_migrations';

/**
 * Applies drizzle-kit migrations bundled into the app (no filesystem access at runtime).
 * Each migration runs in its own transaction together with its bookkeeping row, so a failure
 * leaves the database at the previous version rather than half-migrated.
 *
 * Returns the tags that were applied in this call.
 */
export async function migrate(executor: SqlExecutor, bundle: MigrationBundle): Promise<string[]> {
  await executor.exec(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
       idx INTEGER PRIMARY KEY,
       tag TEXT NOT NULL UNIQUE,
       applied_at INTEGER NOT NULL
     )`,
  );
  const appliedRows = await executor.query(`SELECT idx FROM ${MIGRATIONS_TABLE}`, []);
  const applied = new Set(appliedRows.map((row) => Number(row[0])));

  const entries = [...bundle.journal.entries].sort((a, b) => a.idx - b.idx);
  const ran: string[] = [];

  for (const entry of entries) {
    if (applied.has(entry.idx)) continue;
    const key = `m${String(entry.idx).padStart(4, '0')}`;
    const sql = bundle.migrations[key];
    if (sql === undefined) {
      throw new Error(`Migration ${entry.tag} is in the journal but not in the bundle (${key}).`);
    }
    const statements = sql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    await executor.exec('BEGIN IMMEDIATE');
    try {
      for (const statement of statements) {
        await executor.query(statement, []);
      }
      await executor.query(
        `INSERT INTO ${MIGRATIONS_TABLE} (idx, tag, applied_at) VALUES (?, ?, ?)`,
        [entry.idx, entry.tag, Date.now()],
      );
      await executor.exec('COMMIT');
    } catch (error) {
      await executor.exec('ROLLBACK');
      throw error;
    }
    ran.push(entry.tag);
  }

  // Fail closed if a migration left a broken foreign key behind.
  const fkProblems = await executor.query('PRAGMA foreign_key_check', []);
  if (fkProblems.length > 0) {
    throw new Error(`Foreign key check failed after migration (${fkProblems.length} rows).`);
  }
  return ran;
}
