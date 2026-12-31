import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { accounts } from "../db/schema.ts";

export const bankConnections = sqliteTable("bank_connections", {
  id: text("id").primaryKey(),
  provider: text("provider", { enum: ["enable_banking"] }).notNull(),
  aspspName: text("aspsp_name").notNull(),
  aspspCountry: text("aspsp_country").notNull(),
  status: text("status", { enum: ["pending", "active", "expired"] }).notNull(),
  state: text("state"),
  sessionId: text("session_id"),
  validUntil: integer("valid_until"),
  accounts: text("accounts").notNull().default("[]"),
  createdAt: integer("created_at").notNull(),
});

export const bankLinks = sqliteTable(
  "bank_links",
  {
    accountId: text("account_id")
      .primaryKey()
      .references(() => accounts.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => bankConnections.id),
    providerAccountId: text("provider_account_id").notNull(),
    identificationHash: text("identification_hash"),
    currency: text("currency"),
    historyStart: integer("history_start").notNull(),
    fetchDay: integer("fetch_day"),
    fetchCount: integer("fetch_count").notNull().default(0),
    syncStartedAt: integer("sync_started_at"),
    retryAfter: integer("retry_after"),
    status: text("status", {
      enum: ["new", "ok", "reauth_required", "rate_limited", "attention", "failed"],
    })
      .notNull()
      .default("new"),
    statusMessage: text("status_message"),
    lastSyncedAt: integer("last_synced_at"),
    awaitsStart: integer("awaits_start", { mode: "boolean" }).notNull().default(false),
    missedFrom: integer("missed_from"),
    missedTo: integer("missed_to"),
    missedAt: integer("missed_at"),
    bankBalance: integer("bank_balance"),
    bankBalanceType: text("bank_balance_type"),
    bankBalanceAt: integer("bank_balance_at"),
  },
  (table) => [index("bank_links_connection").on(table.connectionId)],
);
