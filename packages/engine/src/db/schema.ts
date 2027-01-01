import { Option, Schema } from "effect";
import { sql } from "drizzle-orm";
import {
  check,
  customType,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();

const flag = (name: string) => integer(name, { mode: "boolean" }).notNull().default(false);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const categoryGroups = sqliteTable("category_groups", {
  id: id(),
  name: text("name").notNull(),
  isIncome: flag("is_income"),
  hidden: flag("hidden"),
  sortOrder: integer("sort_order").notNull().default(0),
  description: text("description"),
});

export const accounts = sqliteTable(
  "accounts",
  {
    id: id(),
    name: text("name").notNull(),
    type: text("type", { enum: ["asset", "liability", "equity", "income", "expense"] }).notNull(),
    onBudget: flag("on_budget"),
    closed: flag("closed"),
    hidden: flag("hidden"),
    groupId: text("group_id").references(() => categoryGroups.id),
    parentId: text("parent_id").references((): AnySQLiteColumn => accounts.id),
    sortOrder: integer("sort_order").notNull().default(0),
    system: text("system", { enum: ["opening", "uncategorized"] }),
    description: text("description"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("accounts_type").on(table.type),
    uniqueIndex("accounts_system").on(table.system),
    check(
      "accounts_on_budget_kind",
      sql`${table.onBudget} = 0 OR ${table.type} IN ('asset', 'liability')`,
    ),
  ],
);

export const payees = sqliteTable("payees", {
  id: id(),
  name: text("name").notNull(),
  description: text("description"),
  favorite: flag("favorite"),
  learnCategories: integer("learn_categories", { mode: "boolean" }).notNull().default(true),
});

export const payeesApart = sqliteTable(
  "payees_apart",
  {
    payeeId: text("payee_id")
      .notNull()
      .references(() => payees.id, { onDelete: "cascade" }),
    otherId: text("other_id")
      .notNull()
      .references(() => payees.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.payeeId, table.otherId] })],
);

export const dismissedAccountSuggestions = sqliteTable("dismissed_account_suggestions", {
  accountNumber: text("account_number").primaryKey(),
});

export const transactions = sqliteTable(
  "transactions",
  {
    id: id(),
    date: integer("date").notNull(),
    payeeId: text("payee_id").references(() => payees.id),
    notes: text("notes"),
    scheduleId: text("schedule_id"),
    importedPayee: text("imported_payee"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("transactions_date").on(table.date),
    index("transactions_payee").on(table.payeeId),
    index("transactions_schedule").on(table.scheduleId),
  ],
);

export const postings = sqliteTable(
  "postings",
  {
    id: id(),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    amount: integer("amount").notNull(),
    memo: text("memo"),
    categoryId: text("category_id").references(() => accounts.id),
    cleared: flag("cleared"),
    reconciled: flag("reconciled"),
    sortOrder: integer("sort_order").notNull().default(0),
    importedId: text("imported_id"),
  },
  (table) => [
    index("postings_transaction").on(table.transactionId),
    index("postings_account").on(table.accountId),
    uniqueIndex("postings_imported_id")
      .on(table.accountId, table.importedId)
      .where(sql`${table.importedId} IS NOT NULL`),
  ],
);

export interface KeptLine {
  readonly added?: boolean;
  readonly source: "bank";
  readonly bank: { readonly name: string; readonly country: string };
  readonly currency: string | null;
  readonly line: Schema.JsonObject;
}

export type LeftOutLine = Omit<KeptLine, "line" | "added"> & { readonly line: Schema.Json };

export const seenImports = sqliteTable(
  "seen_imports",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    importedId: text("imported_id").notNull(),
    date: integer("date").notNull(),
    amount: integer("amount").notNull(),
    payee: text("payee"),
    firstSeenAt: integer("first_seen_at").notNull(),
    line: text("line", { mode: "json" }).$type<KeptLine>(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.importedId] })],
);

export const leftOutLines = sqliteTable(
  "left_out_lines",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    line: text("line", { mode: "json" }).notNull().$type<LeftOutLine>(),
    firstSeenAt: integer("first_seen_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.line] })],
);

export const importedRows = sqliteTable(
  "imported_rows",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    date: integer("date").notNull(),
    amount: integer("amount").notNull(),
    payee: text("payee"),
    notes: text("notes"),
    importedId: text("imported_id"),
  },
  (table) => [
    index("imported_rows_transaction").on(table.transactionId),
    index("imported_rows_account").on(table.accountId),
  ],
);

export const budgets = sqliteTable(
  "budgets",
  {
    budgetType: text("budget_type", { enum: ["envelope", "tracking"] }).notNull(),
    month: integer("month").notNull(),
    categoryId: text("category_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull().default(0),
    carryover: flag("carryover"),
    goal: integer("goal"),
    longGoal: integer("long_goal"),
  },
  (table) => [primaryKey({ columns: [table.budgetType, table.month, table.categoryId] })],
);

export const budgetMonths = sqliteTable(
  "budget_months",
  {
    budgetType: text("budget_type", { enum: ["envelope", "tracking"] }).notNull(),
    month: integer("month").notNull(),
    hold: integer("hold").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.budgetType, table.month] })],
);

export const notes = sqliteTable("notes", {
  id: id(),
  note: text("note").notNull(),
});

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const ruleItems = customType<{ data: unknown; driverData: string }>({
  dataType: () => "text",
  fromDriver: (stored) => Option.getOrElse(parseJson(stored), () => stored),
  toDriver: (items) => JSON.stringify(items),
});

export const rules = sqliteTable("rules", {
  id: id(),
  stage: text("stage", { enum: ["pre", "default", "post"] })
    .notNull()
    .default("default"),
  conditionsOp: text("conditions_op", { enum: ["and", "or"] })
    .notNull()
    .default("and"),
  conditions: ruleItems("conditions").notNull(),
  actions: ruleItems("actions").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const schedules = sqliteTable("schedules", {
  id: id(),
  name: text("name"),
  ruleId: text("rule_id")
    .notNull()
    .references(() => rules.id),
  nextDate: integer("next_date"),
  completed: flag("completed"),
  postsTransaction: flag("posts_transaction"),
  createdAt: integer("created_at").notNull(),
});

export const tags = sqliteTable("tags", {
  id: id(),
  tag: text("tag").notNull().unique(),
  color: text("color"),
  description: text("description"),
  hidden: flag("hidden"),
});

export const dashboardPages = sqliteTable(
  "dashboard_pages",
  {
    id: id(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    host: text("host", { enum: ["transactions", "payees"] }),
  },
  (table) => [
    uniqueIndex("dashboard_pages_host")
      .on(table.host)
      .where(sql`${table.host} IS NOT NULL`),
  ],
);

export const widgets = sqliteTable("widgets", {
  id: id(),
  pageId: text("page_id")
    .notNull()
    .references(() => dashboardPages.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  meta: text("meta"),
  config: text("config", { mode: "json" }).$type<Schema.Json>(),
  definition: text("definition", { mode: "json" }).$type<Schema.Json>(),
});

export const customReports = sqliteTable("custom_reports", {
  id: id(),
  name: text("name").notNull(),
  definition: text("definition", { mode: "json" }).$type<Schema.Json>().notNull(),
  legacyDefinition: text("legacy_definition"),
  createdAt: integer("created_at").notNull(),
});

export const undoLog = sqliteTable(
  "undo_log",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    groupId: integer("group_id").notNull(),
    stack: text("stack", { enum: ["undo", "redo"] }).notNull(),
    statement: text("statement").notNull(),
  },
  (table) => [index("undo_log_group").on(table.groupId)],
);

export const undoState = sqliteTable("undo_state", {
  id: integer("id").primaryKey(),
  groupId: integer("group_id").notNull().default(0),
  stack: text("stack", { enum: ["undo", "redo"] })
    .notNull()
    .default("undo"),
  active: flag("active"),
});
