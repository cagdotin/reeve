import { nearestInTree } from "@reeve/contract/receipts";
import { categorySubtree } from "@reeve/contract/rules";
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

export const effectiveItemCategory = (
  context: Context,
  line: Pick<LineRow, "itemCategoryId" | "productId">,
): string | null => line.itemCategoryId ?? productItemCategory(context, line.productId);

export const effectiveBudgetCategory = (
  context: Context,
  line: Pick<LineRow, "itemCategoryId" | "productId" | "budgetCategoryId" | "appliedCategoryId">,
): string | null =>
  line.budgetCategoryId ??
  line.appliedCategoryId ??
  itemBudgetCategory(context, effectiveItemCategory(context, line));

export const itemSubtree = (context: Context, id: string): Set<string> =>
  categorySubtree([...context.itemCategories.values()], id);

export const productSubtree = (context: Context, id: string): Set<string> =>
  categorySubtree([...context.products.values()], id);

export const productLineage = (context: Context, id: string): string[] => {
  const ids = [id];
  for (
    let at = context.products.get(id)?.parentId ?? null;
    at !== null && !ids.includes(at);
    at = context.products.get(at)?.parentId ?? null
  ) {
    ids.push(at);
  }
  return ids;
};
