import { FEATURES } from "@reeve/contract/features";
import { eq, inArray, sql } from "drizzle-orm";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { inList } from "../ledger/sql.ts";
import { changeRow } from "../db/change.ts";
import { autoApply } from "./apply.ts";
import { ledgerTransactions } from "./ledger.ts";
import * as r from "./schema.ts";
import type { Receipt } from "./types.ts";
import { getReceipt, summaries } from "./view.ts";
import { defined } from "../defined.ts";

export type Touched = readonly string[] | "all";

interface State {
  readonly transactionId: string;
  readonly ready: boolean;
  readonly applied: boolean;
  readonly autoApplied: boolean;
  readonly isSplit: boolean;
}

const soleClaims = (book: Book, touched: Touched): Map<string, string> => {
  if (touched !== "all" && touched.length === 0) {
    return new Map();
  }
  const ids = touched === "all" ? [] : [...new Set(touched)];
  const rows = book.db.all<{ receipt_id: string; transaction_id: string }>(
    sql`SELECT rp.receipt_id, rp.transaction_id FROM receipt_payments rp
       WHERE (SELECT count(*) FROM receipt_payments o WHERE o.receipt_id = rp.receipt_id) = 1
         AND (SELECT count(*) FROM receipt_payments o WHERE o.transaction_id = rp.transaction_id) = 1
         ${touched === "all" ? sql`` : sql`AND rp.receipt_id IN (${inList(ids)})`}`,
  );
  return new Map(rows.map((row) => [row.receipt_id, row.transaction_id]));
};

const states = (book: Book, touched: Touched): Map<string, State> => {
  const claims = soleClaims(book, touched);
  if (claims.size === 0) {
    return new Map();
  }
  const rows = book.db
    .select()
    .from(r.receipts)
    .where(inArray(r.receipts.id, [...claims.keys()]))
    .all();

  const transactions = ledgerTransactions(book, [...claims.values()]);
  const applyingItself = new Set(rows.filter((row) => row.autoApplied).map((row) => row.id));

  return new Map(
    summaries(book, rows).map(({ id, status }) => {
      const transactionId = defined(claims.get(id));
      return [
        id,
        {
          transactionId,
          ready: status.balanced && status.matched && status.categorized,
          applied: status.applied,
          autoApplied: applyingItself.has(id),
          isSplit: defined(transactions.get(transactionId)).currentCategory === undefined,
        },
      ];
    }),
  );
};

const changedByHand = (was: State) => was.ready && !was.applied;

const ownsSplit = (was: State | undefined, transactionId: string) =>
  was !== undefined && was.transactionId === transactionId && (was.applied || was.autoApplied);

type CurrentReceipt = (receipt: Receipt) => Receipt;

type Refresh<A> = (result: A, current: CurrentReceipt) => A;

export const holdsNoReceipt = <A>(result: A): A => result;

export const isReceipt: Refresh<Receipt> = (receipt, current) => current(receipt);

export const holdsReceipt = <A extends { readonly receipt: Receipt }>(
  result: A,
  current: CurrentReceipt,
): A => ({ ...result, receipt: current(result.receipt) });

export const eachHoldsReceipt = <A extends { readonly receipt: Receipt }>(
  results: A[],
  current: CurrentReceipt,
): A[] => results.map((result) => holdsReceipt(result, current));

export const autoApplying =
  <I, A>(
    touched: (book: Book, input: I) => Touched,
    handler: (book: Book, input: I) => A,
    refresh: Refresh<A>,
    created: (result: A) => readonly string[] = () => [],
  ) =>
  (book: Book, input: I): A => {
    if (!FEATURES.purchases || !readSettings(book.db).autoApplyReceipts) {
      return handler(book, input);
    }
    const scope = touched(book, input);
    const before = states(book, scope);
    const result = handler(book, input);
    const after = states(book, scope === "all" ? "all" : [...scope, ...created(result)]);
    const applied = new Set<string>();
    for (const [id, was] of before) {
      if (was.autoApplied && changedByHand(was)) {
        changeRow(book.db, r.receipts, id, { autoApplied: false });
      }
    }
    for (const [id, state] of after) {
      if (!state.ready || state.applied) {
        continue;
      }
      const was = before.get(id);
      if (was !== undefined && changedByHand(was)) {
        continue;
      }
      if (state.isSplit && !ownsSplit(was, state.transactionId)) {
        continue;
      }
      if (autoApply(book, id, state.transactionId)) {
        applied.add(id);
      }
    }

    return applied.size === 0
      ? result
      : refresh(result, (receipt) =>
          applied.has(receipt.id) ? getReceipt(book, receipt.id) : receipt,
        );
  };

export const lineReceipt = (book: Book, id: string): Touched =>
  book.db
    .select({ id: r.receiptLines.receiptId })
    .from(r.receiptLines)
    .where(eq(r.receiptLines.id, id))
    .all()
    .map((row) => row.id);

export const adjustmentReceipt = (book: Book, id: string): Touched =>
  book.db
    .select({ id: r.receiptAdjustments.receiptId })
    .from(r.receiptAdjustments)
    .where(eq(r.receiptAdjustments.id, id))
    .all()
    .map((row) => row.id);
