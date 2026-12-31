import { and, eq, inArray, isNull } from "drizzle-orm";
import { invalid, notFound } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";

export type AccountRow = typeof t.accounts.$inferSelect;

interface Typed {
  readonly type: string;
}

interface Balance {
  readonly type: "asset" | "liability";
}

export type BalanceAccountRow = AccountRow & Balance;

export const isBalance = <Row extends Typed>(row: Row | undefined): row is Row & Balance =>
  row?.type === "asset" || row?.type === "liability";

export const isIncomeOrExpense = (row: Typed | undefined) =>
  row?.type === "income" || row?.type === "expense";

export const isCategory = (row: Typed & { readonly system: string | null }) =>
  isIncomeOrExpense(row) && row.system === null;

export const balanceAccounts = inArray(t.accounts.type, ["asset", "liability"]);

export const categoryAccounts = and(
  inArray(t.accounts.type, ["income", "expense"]),
  isNull(t.accounts.system),
);

export const findAccount = (db: Db, id: string | null): AccountRow | undefined =>
  id === null ? undefined : db.select().from(t.accounts).where(eq(t.accounts.id, id)).get();

export const accountRow = (db: Db, id: string): AccountRow =>
  findAccount(db, id) ?? notFound("account", id);

export const balanceAccount = (db: Db, id: string): BalanceAccountRow => {
  const row = accountRow(db, id);
  return isBalance(row) ? row : invalid(`${row.name} is not an asset or liability account`);
};

export const categoryRow = (db: Db, id: string): AccountRow => {
  const row = findAccount(db, id);
  return row !== undefined && isCategory(row) ? row : notFound("category", id);
};

type Named = typeof t.accounts | typeof t.categoryGroups | typeof t.payees;

export const nameOf = (db: Db, table: Named, id: string | null): string | null =>
  id === null
    ? null
    : (db.select({ name: table.name }).from(table).where(eq(table.id, id)).get()?.name ?? null);

export const namesOf = (db: Db, table: Named): Map<string, string> =>
  new Map(
    db
      .select({ id: table.id, name: table.name })
      .from(table)
      .all()
      .map((row) => [row.id, row.name]),
  );
