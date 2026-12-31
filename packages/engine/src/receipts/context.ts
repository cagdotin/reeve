import { nearestInTree } from "@reeve/contract/receipts";
import { eq } from "drizzle-orm";
import { notFound } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import * as r from "./schema.ts";
import { categoryAccounts } from "../ledger/account-row.ts";
import { byId } from "../db/rows.ts";

export type ItemCategoryRow = typeof r.itemCategories.$inferSelect;

export type ProductRow = typeof r.products.$inferSelect;

export type LineRow = typeof r.receiptLines.$inferSelect;

export const productRow = (db: Db, id: string): ProductRow =>
  db.select().from(r.products).where(eq(r.products.id, id)).get() ?? notFound("product", id);

export interface Context {
  readonly itemCategories: ReadonlyMap<string, ItemCategoryRow>;
  readonly products: ReadonlyMap<string, ProductRow>;
  readonly budgetCategories: ReadonlyMap<string, string>;
}

export const loadContext = (book: Book): Context => ({
  itemCategories: byId(book.db.select().from(r.itemCategories).all()),
  products: byId(book.db.select().from(r.products).all()),
  budgetCategories: new Map(
    book.db
      .select({ id: t.accounts.id, name: t.accounts.name })
      .from(t.accounts)
      .where(categoryAccounts)
      .all()
      .map((row) => [row.id, row.name]),
  ),
});

export const productItemCategory = (context: Context, productId: string | null): string | null =>
  nearestInTree(
    productId,
    (id) => context.products.get(id)?.parentId,
    (id) => context.products.get(id)?.itemCategoryId,
  );

export const itemBudgetCategory = (
  context: Context,
  itemCategoryId: string | null,
): string | null =>
  nearestInTree(
    itemCategoryId,
    (id) => context.itemCategories.get(id)?.parentId,
    (id) => context.itemCategories.get(id)?.budgetCategoryId,
  );

type LineCategories = Pick<LineRow, "itemCategoryId" | "budgetCategoryId" | "productId">;

export const effectiveItemCategory = (context: Context, line: LineCategories): string | null =>
  line.itemCategoryId ?? productItemCategory(context, line.productId);

export const effectiveBudgetCategory = (context: Context, line: LineCategories): string | null =>
  line.budgetCategoryId ?? itemBudgetCategory(context, effectiveItemCategory(context, line));

export const itemSubtree = (context: Context, id: string): Set<string> => {
  const children = Map.groupBy(context.itemCategories.values(), (row) => row.parentId);
  const ids = new Set<string>();
  const visit = (at: string) => {
    if (ids.has(at)) {
      return;
    }
    ids.add(at);
    for (const child of children.get(at) ?? []) {
      visit(child.id);
    }
  };
  visit(id);
  return ids;
};

export const productSubtree = (context: Context, id: string): Set<string> => {
  const children = Map.groupBy(context.products.values(), (row) => row.parentId);
  const ids = new Set<string>();
  const visit = (at: string) => {
    if (ids.has(at)) {
      return;
    }
    ids.add(at);
    for (const child of children.get(at) ?? []) {
      visit(child.id);
    }
  };
  visit(id);
  return ids;
};
