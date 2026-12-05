import { eq } from 'drizzle-orm';

import { createNodeSqliteExecutor } from '@/test/nodeSqliteExecutor';

import { createDrizzle } from './drizzle';
import { migrate, type MigrationBundle } from './migrate';
import bundle from './migrations/migrations';
import * as s from './schema';

const HASH = 'a'.repeat(64);

/** Drizzle wraps driver errors as "Failed query: ..."; the SQLite reason is on `cause`. */
async function expectDbError(promise: Promise<unknown>, reason: RegExp): Promise<void> {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  // node:sqlite errors come from another realm under Jest, so check shape, not instanceof.
  expect(error).toHaveProperty('message');
  const err = error as { message: string; cause?: { message?: unknown } };
  const message = typeof err.cause?.message === 'string' ? err.cause.message : err.message;
  expect(message).toMatch(reason);
}

async function freshDb() {
  const executor = createNodeSqliteExecutor();
  await executor.exec('PRAGMA foreign_keys = ON');
  await migrate(executor, bundle);
  return { executor, db: createDrizzle(executor) };
}

describe('migrate', () => {
  it('creates all PRD tables', async () => {
    const { executor } = await freshDb();
    const rows = await executor.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      [],
    );
    expect(rows.map((r) => r[0])).toEqual([
      '__app_migrations',
      'accounts',
      'alert_log',
      'budgets',
      'categories',
      'merchant_aliases',
      'merchants',
      'rules',
      'transactions',
    ]);
  });

  it('is idempotent', async () => {
    const { executor } = await freshDb();
    await expect(migrate(executor, bundle)).resolves.toEqual([]);
  });

  it('rolls back a failing migration and keeps the previous version', async () => {
    const executor = createNodeSqliteExecutor();
    const broken: MigrationBundle = {
      journal: { entries: [{ idx: 0, when: 0, tag: '0000_bad', breakpoints: true }] },
      migrations: {
        m0000: 'CREATE TABLE ok_table (id INTEGER);--> statement-breakpoint\nNOT VALID SQL',
      },
    };
    await expect(migrate(executor, broken)).rejects.toThrow();
    const tables = await executor.query(
      "SELECT name FROM sqlite_master WHERE name = 'ok_table'",
      [],
    );
    expect(tables).toEqual([]);
    const applied = await executor.query('SELECT count(*) FROM __app_migrations', []);
    expect(applied[0]?.[0]).toBe(0);
  });

  it('refuses a journal entry with no bundled SQL', async () => {
    const executor = createNodeSqliteExecutor();
    await expect(
      migrate(executor, {
        journal: { entries: [{ idx: 0, when: 0, tag: '0000_x', breakpoints: true }] },
        migrations: {},
      }),
    ).rejects.toThrow('not in the bundle');
  });
});

describe('schema constraints', () => {
  const txn = { amountPaise: 100, direction: 'debit' as const, txnTime: new Date(0) };

  it('round-trips a transaction through Drizzle with paise and UTC ms', async () => {
    const { db } = await freshDb();
    const time = new Date(Date.UTC(2026, 11, 1, 4, 30));
    const [inserted] = await db
      .insert(s.transactions)
      .values({
        ...txn,
        amountPaise: 1_00_000_00,
        txnTime: time,
        source: 'sms',
        sourceRefHash: HASH,
      })
      .returning();
    expect(inserted?.id).toBeGreaterThan(0);
    const row = await db.query.transactions.findFirst({
      where: eq(s.transactions.id, inserted!.id),
    });
    expect(row?.amountPaise).toBe(10_000_000);
    expect(row?.txnTime.toISOString()).toBe('2026-12-01T04:30:00.000Z');
    expect(row?.status).toBe('confirmed');
  });

  it('rejects the same source hash twice for one source, allows it across sources', async () => {
    const { db } = await freshDb();
    const row = { ...txn, sourceRefHash: HASH };
    await db.insert(s.transactions).values({ ...row, source: 'sms' });
    await expectDbError(db.insert(s.transactions).values({ ...row, source: 'sms' }), /UNIQUE/);
    await db.insert(s.transactions).values({ ...row, source: 'email' });
    expect(await db.select().from(s.transactions)).toHaveLength(2);
  });

  it('rejects a raw message or any non-hash in source_ref_hash', async () => {
    const { db } = await freshDb();
    const raw = 'Rs.500 debited from a/c XX1234 to merchant';
    await expectDbError(
      db.insert(s.transactions).values({ ...txn, source: 'sms', sourceRefHash: raw }),
      /CHECK/,
    );
  });

  it('requires a hash for sms/email and forbids one for manual', async () => {
    const { db } = await freshDb();
    await expectDbError(db.insert(s.transactions).values({ ...txn, source: 'sms' }), /CHECK/);
    await expectDbError(
      db.insert(s.transactions).values({ ...txn, source: 'manual', sourceRefHash: HASH }),
      /CHECK/,
    );
    await db.insert(s.transactions).values({ ...txn, source: 'manual' });
    expect(await db.select().from(s.transactions)).toHaveLength(1);
  });

  it('rejects non-positive amounts and unknown enum values', async () => {
    const { executor } = await freshDb();
    const insert = (amount: number, direction: string) =>
      executor.query(
        "INSERT INTO transactions (amount_paise, direction, txn_time, source) VALUES (?, ?, 1, 'manual')",
        [amount, direction],
      );
    await expectDbError(insert(0, 'debit'), /CHECK/);
    await expectDbError(insert(1, 'sideways'), /CHECK/);
  });

  it('allows only one overall budget and one budget per category', async () => {
    const { db } = await freshDb();
    await db.insert(s.budgets).values({ amountPaise: 1_00_000_00 });
    await expectDbError(db.insert(s.budgets).values({ amountPaise: 5_000_00 }), /UNIQUE/);

    const [food] = await db.insert(s.categories).values({ name: 'Food & Dining' }).returning();
    const categoryBudget = { scope: 'category' as const, categoryId: food!.id, amountPaise: 100 };
    await db.insert(s.budgets).values(categoryBudget);
    await expectDbError(db.insert(s.budgets).values(categoryBudget), /UNIQUE/);
  });

  it('rejects a category budget without a category', async () => {
    const { db } = await freshDb();
    await expectDbError(
      db.insert(s.budgets).values({ scope: 'category', amountPaise: 100 }),
      /CHECK/,
    );
  });

  it('defaults budget thresholds to 75/90/100 and bounds the reset day', async () => {
    const { db } = await freshDb();
    const [budget] = await db.insert(s.budgets).values({ amountPaise: 100 }).returning();
    expect(budget?.thresholds).toEqual([75, 90, 100]);
    await db.delete(s.budgets);
    await expectDbError(
      db.insert(s.budgets).values({ amountPaise: 100, periodStartDay: 31 }),
      /CHECK/,
    );
  });

  it('fires each alert threshold once per period', async () => {
    const { db } = await freshDb();
    const [budget] = await db.insert(s.budgets).values({ amountPaise: 100 }).returning();
    const alert = {
      budgetId: budget!.id,
      period: '2026-12-01',
      threshold: 90,
      firedAt: new Date(),
    };
    await db.insert(s.alertLog).values(alert);
    await expectDbError(db.insert(s.alertLog).values(alert), /UNIQUE/);
    await db.insert(s.alertLog).values({ ...alert, period: '2027-01-01' });
    expect(await db.select().from(s.alertLog)).toHaveLength(2);
  });

  it('keeps top-level category names unique', async () => {
    const { db } = await freshDb();
    await db.insert(s.categories).values({ name: 'Fashion' });
    await expectDbError(db.insert(s.categories).values({ name: 'Fashion' }), /UNIQUE/);
  });

  it('cascades alert log rows when a budget is deleted', async () => {
    const { db } = await freshDb();
    const [budget] = await db.insert(s.budgets).values({ amountPaise: 100 }).returning();
    await db
      .insert(s.alertLog)
      .values({ budgetId: budget!.id, period: '2026-12-01', threshold: 75, firedAt: new Date() });
    await db.delete(s.budgets).where(eq(s.budgets.id, budget!.id));
    expect(await db.select().from(s.alertLog)).toEqual([]);
  });
});
