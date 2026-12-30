import { isPlanApplied, planSplit } from "@reeve/contract/receipts";
import type { SplitPlan } from "@reeve/contract/receipts";
import { asc, inArray } from "drizzle-orm";
import type { Book } from "../book.ts";
import { effectiveBudgetCategory } from "./context.ts";
import type { Context } from "./context.ts";
import type { Claim, LedgerTransaction } from "./ledger.ts";
import * as r from "./schema.ts";

export type SplitLines = ReadonlyMap<
  string,
  readonly { readonly budgetCategoryId: string | null; readonly lineTotal: number }[]
>;

export const splitLines = (
  book: Book,
  context: Context,
  receiptIds: readonly string[],
): SplitLines => {
  const unique = [...new Set(receiptIds)];

  const rows =
    unique.length === 0
      ? []
      : book.db
          .select()
          .from(r.receiptLines)
          .where(inArray(r.receiptLines.receiptId, unique))
          .orderBy(asc(r.receiptLines.position))
          .all();

  const byReceipt = Map.groupBy(rows, (row) => row.receiptId);

  return new Map(
    unique.map((id) => [
      id,
      (byReceipt.get(id) ?? []).map((line) => ({
        budgetCategoryId: effectiveBudgetCategory(context, line),
        lineTotal: line.lineTotal,
      })),
    ]),
  );
};

export const planFor = (
  transaction: LedgerTransaction,
  claims: readonly Claim[],
  lines: SplitLines,
  remainderCategory: string | null,
): SplitPlan => {
  if (transaction.side === null) {
    return { ok: false, reason: "The transaction is a transfer between two accounts" };
  }

  return planSplit({
    amount: -transaction.side.amount,
    receipts: claims.flatMap((claim) =>
      claim.transactionId === transaction.id
        ? [
            {
              id: claim.receiptId,
              amount: claim.amount,
              lines: lines.get(claim.receiptId) ?? [],
            },
          ]
        : [],
    ),
    remainderCategory,
    currentCategory: transaction.currentCategory,
  });
};

export const isApplied = (
  transaction: LedgerTransaction,
  claims: readonly Claim[],
  lines: SplitLines,
): boolean => {
  const carries = (remainderCategory: string | null) => {
    const plan = planFor(
      { ...transaction, currentCategory: null },
      claims,
      lines,
      remainderCategory,
    );

    return plan.ok && isPlanApplied(plan, transaction.counter);
  };

  return carries(null) || carries("any category");
};
