import { AdjustmentKind } from "@reeve/contract/catalog";
import { LINKED_BY, PAID_OUTSIDE, UNITS } from "@reeve/contract/receipts";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { accounts, payees, transactions } from "../db/schema.ts";

const id = () => text("id").primaryKey();

const flag = (name: string) => integer(name, { mode: "boolean" }).notNull().default(false);

export const itemCategories = sqliteTable(
  "item_categories",
  {
    id: id(),
    name: text("name").notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => itemCategories.id),
    budgetCategoryId: text("budget_category_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    hidden: flag("hidden"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("item_categories_parent").on(table.parentId)],
);

export const products = sqliteTable(
  "products",
  {
    id: id(),
    name: text("name").notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => products.id),
    itemCategoryId: text("item_category_id").references(() => itemCategories.id, {
      onDelete: "set null",
    }),
    unit: text("unit", { enum: UNITS }).notNull().default("piece"),
    size: real("size"),
    sizeUnit: text("size_unit", { enum: UNITS }),
    notes: text("notes"),
    archived: flag("archived"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("products_parent").on(table.parentId)],
);

export const productAliases = sqliteTable(
  "product_aliases",
  {
    id: id(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    payeeId: text("payee_id").references(() => payees.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    key: text("key").notNull(),
    code: text("code"),
    packSize: real("pack_size"),
    rejected: flag("rejected"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("product_aliases_key").on(table.key),
    index("product_aliases_code").on(table.code),
    index("product_aliases_product").on(table.productId),
  ],
);

export const receipts = sqliteTable(
  "receipts",
  {
    id: id(),
    payeeId: text("payee_id").references(() => payees.id, { onDelete: "set null" }),
    printedStore: text("printed_store"),
    date: integer("date").notNull(),
    time: text("time"),
    total: integer("total").notNull(),
    paidOutside: text("paid_outside", { enum: PAID_OUTSIDE }),
    notes: text("notes"),
    externalId: text("external_id"),
    legacyAutoApplied: flag("auto_applied"),
    autoAppliedSplit: text("auto_applied_split"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("receipts_date").on(table.date),
    index("receipts_payee").on(table.payeeId),
    uniqueIndex("receipts_external_id").on(table.externalId),
  ],
);

export const receiptLines = sqliteTable(
  "receipt_lines",
  {
    id: id(),
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    code: text("code"),
    quantity: real("quantity").notNull().default(1),
    unit: text("unit", { enum: UNITS }),
    unitPrice: real("unit_price"),
    lineTotal: integer("line_total").notNull(),
    packSize: real("pack_size"),
    productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
    itemCategoryId: text("item_category_id").references(() => itemCategories.id, {
      onDelete: "set null",
    }),
    budgetCategoryId: text("budget_category_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    appliedCategoryId: text("applied_category_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
  },
  (table) => [
    index("receipt_lines_receipt").on(table.receiptId),
    index("receipt_lines_product").on(table.productId),
  ],
);

export const receiptAdjustments = sqliteTable(
  "receipt_adjustments",
  {
    id: id(),
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: text("kind", { enum: AdjustmentKind.literals }).notNull(),
    amount: integer("amount").notNull(),
    description: text("description"),
  },
  (table) => [index("receipt_adjustments_receipt").on(table.receiptId)],
);

export const receiptPayments = sqliteTable(
  "receipt_payments",
  {
    id: id(),
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    linkedBy: text("linked_by", { enum: LINKED_BY }),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("receipt_payments_pair").on(table.receiptId, table.transactionId),
    index("receipt_payments_transaction").on(table.transactionId),
  ],
);

export const receiptRefusals = sqliteTable(
  "receipt_refusals",
  {
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.receiptId, table.transactionId] }),
    index("receipt_refusals_transaction").on(table.transactionId),
  ],
);

export const receiptPhotos = sqliteTable(
  "receipt_photos",
  {
    id: id(),
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    uploadSha256: text("upload_sha256").notNull().default(""),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("receipt_photos_receipt").on(table.receiptId)],
);
