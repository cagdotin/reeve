import { and, eq } from "drizzle-orm";
import { notFound } from "../book.ts";
import type { Book } from "../book.ts";
import * as t from "../db/schema.ts";
import { balanceAccounts } from "./account-row.ts";

export interface AccountScope {
  readonly account?: string;
  readonly onBudget?: boolean;
}

export const hasScope = (scope: AccountScope) =>
  scope.account !== undefined || scope.onBudget !== undefined;

export const accountsInScope = (book: Book, scope: AccountScope): string[] => {
  const named = book.db
    .select({ id: t.accounts.id, onBudget: t.accounts.onBudget })
    .from(t.accounts)
    .where(
      and(
        balanceAccounts,
        scope.account === undefined ? undefined : eq(t.accounts.id, scope.account),
      ),
    )
    .all();
  if (scope.account !== undefined && named.length === 0) {
    notFound("account", scope.account);
  }
  return named
    .filter((each) => scope.onBudget === undefined || each.onBudget === scope.onBudget)
    .map((each) => each.id);
};
