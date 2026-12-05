/**
 * On-device schema. Mirrors PRD section 6.
 *
 * Conventions:
 * - Money is integer paise (₹1 = 100). Never floats.
 * - Timestamps are integer milliseconds since epoch, UTC. Format to local time only in the UI.
 * - No column ever holds raw SMS or email text. `source_ref_hash` is a SHA-256 of the source
 *   message, used only for dedup.
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
};

/** SQLite does not enforce text enums; this adds a CHECK so bad values fail at the DB. */
function inList(column: AnySQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} IN (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`;
}

export const ACCOUNT_TYPES = ['bank', 'card', 'wallet', 'cash'] as const;
export const TXN_DIRECTIONS = ['debit', 'credit'] as const;
export const TXN_SOURCES = ['sms', 'email', 'manual'] as const;
export const TXN_STATUSES = ['confirmed', 'needs_review', 'excluded'] as const;
export const BUDGET_SCOPES = ['overall', 'category'] as const;
export const RULE_TYPES = ['merchant_map', 'category_override', 'exclude'] as const;
export const RULE_AUTHORS = ['system', 'user'] as const;

export const accounts = sqliteTable(
  'accounts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type', { enum: ACCOUNT_TYPES }).notNull(),
    institution: text('institution'),
    last4: text('last4'),
    nickname: text('nickname'),
    ...timestamps,
  },
  (t) => [
    unique('accounts_institution_last4_type').on(t.institution, t.last4, t.type),
    check('accounts_type_enum', inList(t.type, ACCOUNT_TYPES)),
    check(
      'accounts_last4_format',
      sql`${t.last4} IS NULL OR ${t.last4} GLOB '[0-9][0-9][0-9][0-9]'`,
    ),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id, {
      onDelete: 'set null',
    }),
    icon: text('icon'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    // NULLs are distinct in SQLite unique indexes, so top-level names need their own index.
    uniqueIndex('categories_top_level_name')
      .on(t.name)
      .where(sql`${t.parentId} IS NULL`),
    uniqueIndex('categories_child_name')
      .on(t.name, t.parentId)
      .where(sql`${t.parentId} IS NOT NULL`),
  ],
);

export const merchants = sqliteTable(
  'merchants',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    displayName: text('display_name').notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [unique('merchants_display_name').on(t.displayName)],
);

/**
 * PRD lists `aliases[]` on Merchant. Stored as rows so alias lookup during ingestion is an
 * indexed equality match instead of a JSON scan. `alias` is stored normalised (lowercase,
 * collapsed whitespace) by the merchant normaliser.
 */
export const merchantAliases = sqliteTable('merchant_aliases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  merchantId: integer('merchant_id')
    .notNull()
    .references(() => merchants.id, { onDelete: 'cascade' }),
  alias: text('alias').notNull().unique(),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    accountId: integer('account_id').references(() => accounts.id, { onDelete: 'set null' }),
    merchantId: integer('merchant_id').references(() => merchants.id, { onDelete: 'set null' }),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    amountPaise: integer('amount_paise').notNull(),
    direction: text('direction', { enum: TXN_DIRECTIONS }).notNull(),
    txnTime: integer('txn_time', { mode: 'timestamp_ms' }).notNull(),
    source: text('source', { enum: TXN_SOURCES }).notNull(),
    /** SHA-256 hex of the source message. Null for manual entries. */
    sourceRefHash: text('source_ref_hash'),
    refNo: text('ref_no'),
    /** Refund to original, or a merged duplicate to its survivor. */
    linkedTxnId: integer('linked_txn_id').references((): AnySQLiteColumn => transactions.id, {
      onDelete: 'set null',
    }),
    status: text('status', { enum: TXN_STATUSES }).notNull().default('confirmed'),
    note: text('note'),
    ...timestamps,
  },
  (t) => [
    unique('transactions_source_ref_hash').on(t.source, t.sourceRefHash),
    index('transactions_txn_time').on(t.txnTime),
    index('transactions_category_time').on(t.categoryId, t.txnTime),
    index('transactions_merchant_time').on(t.merchantId, t.txnTime),
    index('transactions_status').on(t.status),
    check('transactions_direction_enum', inList(t.direction, TXN_DIRECTIONS)),
    check('transactions_source_enum', inList(t.source, TXN_SOURCES)),
    check('transactions_status_enum', inList(t.status, TXN_STATUSES)),
    check(
      'transactions_manual_has_no_hash',
      sql`(${t.source} = 'manual') = (${t.sourceRefHash} IS NULL)`,
    ),
    check('transactions_amount_positive', sql`${t.amountPaise} > 0`),
    check(
      'transactions_hash_format',
      sql`${t.sourceRefHash} IS NULL OR (length(${t.sourceRefHash}) = 64 AND ${t.sourceRefHash} NOT GLOB '*[^0-9a-f]*')`,
    ),
  ],
);

export const budgets = sqliteTable(
  'budgets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Day of month the period resets on. Capped at 28 so every month has it. */
    periodStartDay: integer('period_start_day').notNull().default(1),
    amountPaise: integer('amount_paise').notNull(),
    scope: text('scope', { enum: BUDGET_SCOPES }).notNull().default('overall'),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'cascade' }),
    /** Percent thresholds, JSON array of integers. */
    thresholds: text('thresholds', { mode: 'json' })
      .$type<number[]>()
      .notNull()
      .default(sql`'[75,90,100]'`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('budgets_one_overall')
      .on(t.scope)
      .where(sql`${t.categoryId} IS NULL`),
    uniqueIndex('budgets_one_per_category')
      .on(t.categoryId)
      .where(sql`${t.categoryId} IS NOT NULL`),
    check('budgets_scope_enum', inList(t.scope, BUDGET_SCOPES)),
    check('budgets_period_start_day', sql`${t.periodStartDay} BETWEEN 1 AND 28`),
    check('budgets_amount_positive', sql`${t.amountPaise} > 0`),
    check(
      'budgets_scope_category_consistent',
      sql`(${t.scope} = 'overall' AND ${t.categoryId} IS NULL) OR (${t.scope} = 'category' AND ${t.categoryId} IS NOT NULL)`,
    ),
  ],
);

export const alertLog = sqliteTable(
  'alert_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    budgetId: integer('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    /** Period start as local calendar date, YYYY-MM-DD. */
    period: text('period').notNull(),
    threshold: integer('threshold').notNull(),
    firedAt: integer('fired_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    unique('alert_log_once_per_period').on(t.budgetId, t.period, t.threshold),
    check('alert_log_threshold_range', sql`${t.threshold} BETWEEN 1 AND 200`),
  ],
);

export const rules = sqliteTable(
  'rules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type', { enum: RULE_TYPES }).notNull(),
    pattern: text('pattern').notNull(),
    target: text('target').notNull(),
    createdBy: text('created_by', { enum: RULE_AUTHORS }).notNull(),
    ...timestamps,
  },
  (t) => [
    unique('rules_type_pattern').on(t.type, t.pattern),
    check('rules_type_enum', inList(t.type, RULE_TYPES)),
    check('rules_created_by_enum', inList(t.createdBy, RULE_AUTHORS)),
  ],
);
