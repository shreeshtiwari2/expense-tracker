CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`institution` text,
	`last4` text,
	`nickname` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	CONSTRAINT "accounts_type_enum" CHECK("accounts"."type" IN ('bank', 'card', 'wallet', 'cash')),
	CONSTRAINT "accounts_last4_format" CHECK("accounts"."last4" IS NULL OR "accounts"."last4" GLOB '[0-9][0-9][0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_institution_last4_type` ON `accounts` (`institution`,`last4`,`type`);--> statement-breakpoint
CREATE TABLE `alert_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`budget_id` integer NOT NULL,
	`period` text NOT NULL,
	`threshold` integer NOT NULL,
	`fired_at` integer NOT NULL,
	FOREIGN KEY (`budget_id`) REFERENCES `budgets`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "alert_log_threshold_range" CHECK("alert_log"."threshold" BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_log_once_per_period` ON `alert_log` (`budget_id`,`period`,`threshold`);--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`period_start_day` integer DEFAULT 1 NOT NULL,
	`amount_paise` integer NOT NULL,
	`scope` text DEFAULT 'overall' NOT NULL,
	`category_id` integer,
	`thresholds` text DEFAULT '[75,90,100]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "budgets_scope_enum" CHECK("budgets"."scope" IN ('overall', 'category')),
	CONSTRAINT "budgets_period_start_day" CHECK("budgets"."period_start_day" BETWEEN 1 AND 28),
	CONSTRAINT "budgets_amount_positive" CHECK("budgets"."amount_paise" > 0),
	CONSTRAINT "budgets_scope_category_consistent" CHECK(("budgets"."scope" = 'overall' AND "budgets"."category_id" IS NULL) OR ("budgets"."scope" = 'category' AND "budgets"."category_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budgets_one_overall` ON `budgets` (`scope`) WHERE "budgets"."category_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `budgets_one_per_category` ON `budgets` (`category_id`) WHERE "budgets"."category_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`parent_id` integer,
	`icon` text,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_top_level_name` ON `categories` (`name`) WHERE "categories"."parent_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `categories_child_name` ON `categories` (`name`,`parent_id`) WHERE "categories"."parent_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `merchant_aliases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`merchant_id` integer NOT NULL,
	`alias` text NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_aliases_alias_unique` ON `merchant_aliases` (`alias`);--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`display_name` text NOT NULL,
	`category_id` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchants_display_name` ON `merchants` (`display_name`);--> statement-breakpoint
CREATE TABLE `rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`pattern` text NOT NULL,
	`target` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	CONSTRAINT "rules_type_enum" CHECK("rules"."type" IN ('merchant_map', 'category_override', 'exclude')),
	CONSTRAINT "rules_created_by_enum" CHECK("rules"."created_by" IN ('system', 'user'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rules_type_pattern` ON `rules` (`type`,`pattern`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer,
	`merchant_id` integer,
	`category_id` integer,
	`amount_paise` integer NOT NULL,
	`direction` text NOT NULL,
	`txn_time` integer NOT NULL,
	`source` text NOT NULL,
	`source_ref_hash` text,
	`ref_no` text,
	`linked_txn_id` integer,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`linked_txn_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "transactions_direction_enum" CHECK("transactions"."direction" IN ('debit', 'credit')),
	CONSTRAINT "transactions_source_enum" CHECK("transactions"."source" IN ('sms', 'email', 'manual')),
	CONSTRAINT "transactions_status_enum" CHECK("transactions"."status" IN ('confirmed', 'needs_review', 'excluded')),
	CONSTRAINT "transactions_manual_has_no_hash" CHECK(("transactions"."source" = 'manual') = ("transactions"."source_ref_hash" IS NULL)),
	CONSTRAINT "transactions_amount_positive" CHECK("transactions"."amount_paise" > 0),
	CONSTRAINT "transactions_hash_format" CHECK("transactions"."source_ref_hash" IS NULL OR (length("transactions"."source_ref_hash") = 64 AND "transactions"."source_ref_hash" NOT GLOB '*[^0-9a-f]*'))
);
--> statement-breakpoint
CREATE INDEX `transactions_txn_time` ON `transactions` (`txn_time`);--> statement-breakpoint
CREATE INDEX `transactions_category_time` ON `transactions` (`category_id`,`txn_time`);--> statement-breakpoint
CREATE INDEX `transactions_merchant_time` ON `transactions` (`merchant_id`,`txn_time`);--> statement-breakpoint
CREATE INDEX `transactions_status` ON `transactions` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_source_ref_hash` ON `transactions` (`source`,`source_ref_hash`);