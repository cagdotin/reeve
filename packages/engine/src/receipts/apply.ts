import { Schema } from "effect";
import { isPlanApplied } from "@reeve/contract/receipts";
import type { SplitPlan } from "@reeve/contract/receipts";
import { InvalidRequest } from "@reeve/contract";
import { eq, inArray, sql } from "drizzle-orm";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { categoryRow } from "../ledger/account-row.ts";
import { getTransaction, updateTransaction } from "../ledger/transactions.ts";
import { effectiveBudgetCategory, loadContext } from "./context.ts";
import type { Context } from "./context.ts";
import { claimsOn, ledgerTransactions } from "./ledger.ts";
import type { LedgerTransaction } from "./ledger.ts";
import { linkPayment } from "./matching.ts";
import * as r from "./schema.ts";
import { planFor, splitLines } from "./split.ts";
import type { SplitPreview } from "./types.ts";
import { getReceipt, receiptRow } from "./view.ts";
import { defined } from "../defined.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

const REMAINDER_MEMO = "Not on the receipt";

const linkedTransactions = (book: Book, receiptId: string, transaction: string | undefined) => {
  const linked = book.db
    .select({ transactionId: r.receiptPayments.transactionId })
    .from(r.receiptPayments)
    .where(eq(r.receiptPayments.receiptId, receiptId))
    .all()
    .map((row) => row.transactionId);

  if (transaction !== undefined) {
    if (!linked.includes(transaction)) {
      invalid("The transaction does not pay this receipt: link it first");
    }
    return [transaction];
  }
  if (linked.length === 0) {
    invalid("No transaction pays this receipt yet: link one first");
  }
  return linked;
};

const failure = (book: Book, context: Context, transactionId: string, reason: string) => {
  const receipts = claimsOn(book, [transactionId]).map((claim) => claim.receiptId);
  const lines = receipts.flatMap((id) =>
    book.db
      .select()
      .from(r.receiptLines)
      .where(eq(r.receiptLines.receiptId, id))
      .all()
      .filter((line) => effectiveBudgetCategory(context, line) === null),
  );

  return lines.length === 0
    ? invalid(reason)
    : invalid(
        `These lines have no budget category; give them one (or their item category one): ${lines
          .map((line) => `${line.position} "${line.text}" (${line.id})`)
          .join(", ")}`,
      );
};

interface Planned {
  readonly transaction: LedgerTransaction;
  readonly plan: Extract<SplitPlan, { ok: true }>;
  readonly receiptIds: readonly string[];
}

const earlierRemainder = (book: Book, transactionId: string): string | null | undefined => {
  const row = book.db.get<{ id: string; system: string | null }>(
    sql`SELECT a.id, a.system FROM postings q JOIN accounts a ON a.id = q.account_id WHERE q.transaction_id = ${transactionId} AND q.memo = ${REMAINDER_MEMO}`,
  );
  if (row === undefined) {
    return undefined;
  }
  if (row.system === "uncategorized") {
    return null;
  }
  return row.id;
};

const planTransaction = (
  book: Book,
  context: Context,
  transactionId: string,
  remainderCategory: string | null,
): Planned => {
  const found = defined(ledgerTransactions(book, [transactionId]).get(transactionId));
  const transaction =
    found.currentCategory === undefined
      ? { ...found, currentCategory: earlierRemainder(book, transactionId) }
      : found;
  const claims = claimsOn(book, [transactionId]);
  const result = planFor(
    transaction,
    claims,
    splitLines(
      book,
      context,
      claims.map((claim) => claim.receiptId),
    ),
    remainderCategory,
  );
  if (!result.ok) {
    return failure(book, context, transactionId, result.reason);
  }
  return { transaction, plan: result, receiptIds: claims.map((claim) => claim.receiptId) };
};

const preview = (context: Context, { transaction, plan, receiptIds }: Planned): SplitPreview => {
  const name = (id: string | null) =>
    id === null ? "Uncategorized" : (context.budgetCategories.get(id) ?? "");
  return {
    transactionId: transaction.id,
    accountId: defined(transaction.side).accountId,
    amount: defined(transaction.side).amount,
    receiptIds,
    splits: [
      ...plan.splits.map((split) => ({
        categoryId: split.categoryId,
        category: name(split.categoryId),
        amount: -split.amount,
      })),
      ...(plan.remainder === null
        ? []
        : [
            {
              categoryId: plan.remainder.categoryId,
              category: name(plan.remainder.categoryId),
              amount: -plan.remainder.amount,
            },
          ]),
    ],
    remainder:
      plan.remainder === null ? null : { ...plan.remainder, amount: -plan.remainder.amount },
    spread: plan.spread,
    applied: isPlanApplied(plan, transaction.counter),
  };
};

const checkRemainder = (book: Book, remainderCategory: string | null | undefined) => {
  if (remainderCategory !== undefined && remainderCategory !== null) {
    categoryRow(book.db, remainderCategory);
  }
  return remainderCategory ?? null;
};

export const splitPreview = (
  book: Book,
  input: BookInput<"receipt_split_preview">,
): SplitPreview => {
  receiptRow(book, input.id);
  const linked = linkedTransactions(book, input.id, input.transaction);
  if (linked.length > 1) {
    invalid("Several transactions pay this receipt: name one");
  }
  const context = loadContext(book);
  return preview(
    context,
    planTransaction(
      book,
      context,
      defined(linked[0]),
      checkRemainder(book, input.remainderCategory),
    ),
  );
};

export const applyReceipt = (book: Book, input: BookInput<"apply_receipt_to_transaction">) => {
  receiptRow(book, input.id);
  const remainderCategory = checkRemainder(book, input.remainderCategory);
  if (input.transaction !== undefined) {
    getTransaction(book.db, input.transaction);
    const linked = claimsOn(book, [input.transaction]).some(
      (claim) => claim.receiptId === input.id,
    );
    if (!linked) {
      linkPayment(book, { receipt: input.id, transaction: input.transaction });
    }
  }
  const context = loadContext(book);
  const transactions = linkedTransactions(book, input.id, input.transaction).map((id) =>
    write(book, context, planTransaction(book, context, id, remainderCategory)),
  );
  changeRow(book.db, r.receipts, input.id, { autoApplied: false });
  return { receipt: getReceipt(book, input.id), transactions };
};

const keepCategories = (book: Book, context: Context, receiptIds: readonly string[]) => {
  const lines = book.db
    .select()
    .from(r.receiptLines)
    .where(inArray(r.receiptLines.receiptId, [...receiptIds]))
    .all();
  for (const line of lines) {
    const appliedCategoryId = effectiveBudgetCategory(context, line);
    if (appliedCategoryId !== line.appliedCategoryId) {
      changeRow(book.db, r.receiptLines, line.id, { appliedCategoryId });
    }
  }
};

const write = (book: Book, context: Context, { transaction, plan: split, receiptIds }: Planned) => {
  keepCategories(book, context, receiptIds);
  return updateTransaction(
    book,
    {
      id: transaction.id,
      account: defined(transaction.side).accountId,
      splits: [
        ...split.splits.map((line) => ({ category: line.categoryId, amount: -line.amount })),
        ...(split.remainder === null
          ? []
          : [
              {
                category: split.remainder.categoryId,
                amount: -split.remainder.amount,
                memo: REMAINDER_MEMO,
              },
            ]),
      ],
    },
    { learn: false },
  );
};

export const autoApply = (book: Book, id: string, transactionId: string): boolean => {
  const context = loadContext(book);
  let planned: Planned;
  try {
    planned = planTransaction(book, context, transactionId, null);
  } catch (error) {
    if (Schema.is(InvalidRequest)(error)) {
      return false;
    }
    throw error;
  }
  write(book, context, planned);
  changeRow(book.db, r.receipts, id, { autoApplied: true });
  return true;
};
