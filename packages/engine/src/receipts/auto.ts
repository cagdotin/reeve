import { Predicate } from "effect";
import { FEATURES } from "@reeve/contract/features";
import { eq, inArray } from "drizzle-orm";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { autoApply } from "./apply.ts";
import { inList } from "./context.ts";
import * as r from "./schema.ts";
import { getReceipt, summaries } from "./view.ts";
import { defined } from "../defined.ts";

export type Touched = readonly string[] | "all";

interface State {
  readonly transactionId: string;
  readonly ready: boolean;
  readonly applied: boolean;
}

const soleClaims = (book: Book, touched: Touched): Map<string, string> => {
  if (touched !== "all" && touched.length === 0) {
    return new Map();
  }

  const ids = touched === "all" ? [] : [...new Set(touched)];

  const rows = book.client
    .prepare(
      `SELECT rp.receipt_id, rp.transaction_id FROM receipt_payments rp
       WHERE (SELECT count(*) FROM receipt_payments o WHERE o.receipt_id = rp.receipt_id) = 1
         AND (SELECT count(*) FROM receipt_payments o WHERE o.transaction_id = rp.transaction_id) = 1
         ${touched === "all" ? "" : `AND rp.receipt_id IN (${inList(ids)})`}`,
    )
    .all(...ids) as { receipt_id: string; transaction_id: string }[];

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

  return new Map(
    summaries(book, rows).map(({ id, status }) => [
      id,
      {
        transactionId: defined(claims.get(id)),
        ready: status.balanced && status.matched && status.categorized,
        applied: status.applied,
      },
    ]),
  );
};

const refreshed = (book: Book, value: unknown, applied: ReadonlySet<string>): unknown => {
  if (Array.isArray(value)) {
    return value.map((each) => refreshed(book, each, applied));
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  const record = value as Record<string, unknown>;

  if ("lines" in record && "status" in record && Predicate.isString(record.id)) {
    return applied.has(record.id) ? getReceipt(book, record.id) : value;
  }

  if ("receipt" in record) {
    return { ...record, receipt: refreshed(book, record.receipt, applied) };
  }

  return value;
};

export const autoApplying =
  <I, A>(
    touched: (book: Book, input: I) => Touched,
    handler: (book: Book, input: I) => A,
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

    for (const [id, state] of after) {
      if (!state.ready || state.applied) {
        continue;
      }

      const was = before.get(id);

      if (was !== undefined && was.ready && !was.applied) {
        continue;
      }

      if (autoApply(book, id, state.transactionId)) {
        applied.add(id);
      }
    }

    return applied.size === 0 ? result : (refreshed(book, result, applied) as A);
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
