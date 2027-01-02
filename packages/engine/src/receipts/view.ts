import {
  claimProblem,
  computedLineTotal,
  lineMismatch,
  receiptTotals,
} from "@reeve/contract/receipts";
import { dayToInt, intToDay, formatAmount } from "@reeve/contract/rules";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { byId } from "../db/rows.ts";
import * as t from "../db/schema.ts";
import { inList } from "../ledger/sql.ts";
import { effectiveBudgetCategory, effectiveItemCategory, loadContext } from "./context.ts";
import type { Context, LineRow } from "./context.ts";
import { possibleDuplicates } from "./duplicates.ts";
import { claimsOn, ledgerTransactions } from "./ledger.ts";
import type { Claim, LedgerTransaction } from "./ledger.ts";
import { photoView } from "./photos.ts";
import * as r from "./schema.ts";
import { isApplied, splitLines } from "./split.ts";
import type { SplitLines } from "./split.ts";
import type {
  Receipt,
  ReceiptLine,
  ReceiptStatus,
  ReceiptSummary,
  ReceiptWarning,
} from "./types.ts";
import { defined } from "../defined.ts";
import type { BookInput } from "../handler.ts";

export type ReceiptRow = typeof r.receipts.$inferSelect;

type AdjustmentRow = typeof r.receiptAdjustments.$inferSelect;

type PaymentRow = typeof r.receiptPayments.$inferSelect;

export const receiptRow = (book: Book, id: string): ReceiptRow =>
  book.db.select().from(r.receipts).where(eq(r.receipts.id, id)).get() ?? notFound("receipt", id);

export const lineView = (context: Context, row: LineRow): ReceiptLine => {
  const budgetCategoryId = effectiveBudgetCategory(context, row);
  return {
    id: row.id,
    receiptId: row.receiptId,
    position: row.position,
    text: row.text,
    code: row.code,
    quantity: row.quantity,
    unit: row.unit,
    unitPrice: row.unitPrice,
    lineTotal: row.lineTotal,
    computedTotal: computedLineTotal(row),
    packSize: row.packSize,
    productId: row.productId,
    product: row.productId === null ? null : (context.products.get(row.productId)?.name ?? null),
    itemCategoryId: row.itemCategoryId,
    budgetCategoryId: row.budgetCategoryId,
    notes: row.notes,
    effectiveItemCategoryId: effectiveItemCategory(context, row),
    effectiveBudgetCategoryId: budgetCategoryId,
    effectiveBudgetCategory:
      budgetCategoryId === null ? null : (context.budgetCategories.get(budgetCategoryId) ?? null),
  };
};

interface Loaded {
  readonly context: Context;
  readonly lines: ReadonlyMap<string, readonly LineRow[]>;
  readonly adjustments: ReadonlyMap<string, readonly AdjustmentRow[]>;
  readonly payments: ReadonlyMap<string, readonly PaymentRow[]>;
  readonly payees: ReadonlyMap<string, string>;
  readonly transactions: ReadonlyMap<string, LedgerTransaction>;
  readonly claims: readonly Claim[];
  readonly splitLines: SplitLines;
}

const byReceipt = <A extends { readonly receiptId: string }>(rows: readonly A[]) =>
  Map.groupBy(rows, (row) => row.receiptId);

const load = (book: Book, rows: readonly ReceiptRow[], context = loadContext(book)): Loaded => {
  const ids = rows.map((row) => row.id);
  const lines =
    ids.length === 0
      ? []
      : book.db
          .select()
          .from(r.receiptLines)
          .where(inArray(r.receiptLines.receiptId, ids))
          .orderBy(asc(r.receiptLines.position))
          .all();

  const adjustments =
    ids.length === 0
      ? []
      : book.db
          .select()
          .from(r.receiptAdjustments)
          .where(inArray(r.receiptAdjustments.receiptId, ids))
          .orderBy(asc(r.receiptAdjustments.position))
          .all();

  const payments =
    ids.length === 0
      ? []
      : book.db
          .select()
          .from(r.receiptPayments)
          .where(inArray(r.receiptPayments.receiptId, ids))
          .orderBy(asc(r.receiptPayments.createdAt), sql`rowid`)
          .all();
  const transactionIds = payments.map((payment) => payment.transactionId);
  const claims = claimsOn(book, transactionIds);
  const payeeIds = [...new Set(rows.flatMap((row) => (row.payeeId === null ? [] : [row.payeeId])))];
  return {
    context,
    lines: byReceipt(lines),
    adjustments: byReceipt(adjustments),
    payments: byReceipt(payments),
    payees: new Map(
      payeeIds.length === 0
        ? []
        : book.db
            .select({ id: t.payees.id, name: t.payees.name })
            .from(t.payees)
            .where(inArray(t.payees.id, payeeIds))
            .all()
            .map((row) => [row.id, row.name]),
    ),
    transactions: ledgerTransactions(book, transactionIds),
    claims,
    splitLines: splitLines(
      book,
      context,
      claims.map((claim) => claim.receiptId),
    ),
  };
};

const paymentApplied = (loaded: Loaded, transactionId: string) => {
  const transaction = loaded.transactions.get(transactionId);
  return transaction !== undefined && isApplied(transaction, loaded.claims, loaded.splitLines);
};

const statusOf = (loaded: Loaded, row: ReceiptRow): ReceiptStatus => {
  const lines = loaded.lines.get(row.id) ?? [];
  const payments = loaded.payments.get(row.id) ?? [];
  const totals = receiptTotals({
    lines,
    adjustments: loaded.adjustments.get(row.id) ?? [],
    payments,
    total: row.total,
    paidOutside: row.paidOutside,
  });
  const uncategorizedLines = lines.filter(
    (line) => effectiveBudgetCategory(loaded.context, line) === null,
  ).length;
  return {
    ...totals,
    categorized: lines.length > 0 && uncategorizedLines === 0,
    applied:
      row.paidOutside !== null ||
      (payments.length > 0 &&
        payments.every((payment) => paymentApplied(loaded, payment.transactionId))),
    lineCount: lines.length,
    unassignedLines: lines.filter((line) => line.productId === null).length,
    uncategorizedLines,
  };
};

const warningsOf = (loaded: Loaded, row: ReceiptRow, status: ReceiptStatus): ReceiptWarning[] => {
  const warnings: ReceiptWarning[] = [];
  for (const line of loaded.lines.get(row.id) ?? []) {
    const difference = lineMismatch(line);
    if (difference !== null) {
      warnings.push({
        code: "line_total_mismatch",
        message: `Line ${line.position} "${line.text}": ${formatAmount(line.lineTotal)} given, quantity × unit price is ${formatAmount(line.lineTotal - difference)}`,
        lineId: line.id,
      });
    }
  }

  if (!status.balanced && status.lineCount > 0) {
    warnings.push({
      code: "unbalanced",
      message: `Lines and adjustments come to ${formatAmount(status.expectedTotal)}, the total is ${formatAmount(row.total)} (${formatAmount(status.difference)} apart)`,
      lineId: null,
    });
  }
  const paid = loaded.payments.get(row.id)?.length ?? 0;
  if (paid > 0 && status.paidAmount !== row.total) {
    warnings.push(
      Math.abs(status.paidAmount) < Math.abs(row.total)
        ? {
            code: "unpaid",
            message: `Payments cover ${formatAmount(status.paidAmount)} of ${formatAmount(row.total)}`,
            lineId: null,
          }
        : {
            code: "overpaid",
            message: `Payments come to ${formatAmount(status.paidAmount)}, more than the total ${formatAmount(row.total)}`,
            lineId: null,
          },
    );
  }
  for (const { transactionId } of loaded.payments.get(row.id) ?? []) {
    const side = loaded.transactions.get(transactionId)?.side ?? null;
    const claims = loaded.claims
      .filter((claim) => claim.transactionId === transactionId)
      .map((claim) => claim.amount);
    const problem = side === null ? null : claimProblem(-side.amount, claims);
    if (problem !== null) {
      warnings.push({ code: "overclaimed", message: problem, lineId: null });
    }
  }
  return warnings;
};

const duplicateWarning = (other: string): ReceiptWarning => ({
  code: "possible_duplicate",
  message: `Receipt ${other} has the same day and total: delete one of them if they are the same purchase`,
  lineId: null,
});

const header = (loaded: Loaded, row: ReceiptRow) => ({
  id: row.id,
  payeeId: row.payeeId,
  payee: row.payeeId === null ? null : (loaded.payees.get(row.payeeId) ?? null),
  printedStore: row.printedStore,
  date: intToDay(row.date),
  time: row.time,
  total: row.total,
  paidOutside: row.paidOutside,
  notes: row.notes,
  externalId: row.externalId,
  createdAt: row.createdAt,
});

export const getReceipt = (book: Book, id: string): Receipt => {
  const row = receiptRow(book, id);
  const loaded = load(book, [row]);
  const status = statusOf(loaded, row);
  const duplicates = possibleDuplicates(book, [id]).get(id) ?? [];
  return {
    ...header(loaded, row),
    duplicates,
    lines: (loaded.lines.get(id) ?? []).map((line) => lineView(loaded.context, line)),
    adjustments: (loaded.adjustments.get(id) ?? []).map((adjustment) => ({
      id: adjustment.id,
      position: adjustment.position,
      kind: adjustment.kind,
      amount: adjustment.amount,
      description: adjustment.description,
    })),
    payments: (loaded.payments.get(id) ?? []).map((payment) => {
      const transaction = loaded.transactions.get(payment.transactionId);
      return {
        transactionId: payment.transactionId,
        amount: payment.amount,
        date: transaction?.date ?? intToDay(row.date),
        accountId: transaction?.side?.accountId ?? null,
        account: transaction?.side?.account ?? null,
        payee: transaction?.payee ?? null,
        transactionAmount: transaction?.side?.amount ?? 0,
        applied: paymentApplied(loaded, payment.transactionId),
        linkedBy: payment.linkedBy,
      };
    }),
    photos: book.db
      .select()
      .from(r.receiptPhotos)
      .where(eq(r.receiptPhotos.receiptId, id))
      .orderBy(asc(r.receiptPhotos.position))
      .all()
      .map((photo) => photoView(book, photo)),
    status,
    autoApplied:
      status.applied &&
      (loaded.payments.get(id) ?? []).some(
        ({ transactionId }) =>
          loaded.transactions.get(transactionId)?.split === row.autoAppliedSplit,
      ),
    warnings: [...warningsOf(loaded, row, status), ...duplicates.map(duplicateWarning)],
  };
};

export const summaries = (book: Book, rows: readonly ReceiptRow[]): ReceiptSummary[] => {
  const loaded = load(book, rows);
  const duplicates = possibleDuplicates(
    book,
    rows.map((row) => row.id),
  );
  const photoCounts = new Map(
    rows.length === 0
      ? []
      : book.db
          .all<{ receipt_id: string; n: number }>(
            sql`SELECT receipt_id, count(*) AS n FROM receipt_photos WHERE receipt_id IN (${inList(rows.map((row) => row.id))}) GROUP BY receipt_id`,
          )
          .map((each) => [each.receipt_id, each.n]),
  );

  return rows.map((row) => ({
    ...header(loaded, row),
    duplicates: duplicates.get(row.id) ?? [],
    photoCount: photoCounts.get(row.id) ?? 0,
    payments: (loaded.payments.get(row.id) ?? []).map(({ transactionId, amount }) => ({
      transactionId,
      amount,
    })),
    status: statusOf(loaded, row),
  }));
};

type ReceiptQuery = Omit<
  BookInput<"list_receipts">,
  "noStore" | "stage" | "check" | "itemCategoryId" | "noItemCategory" | "sort" | "descending"
>;

export const receiptRows = (book: Book, query: ReceiptQuery): ReceiptRow[] => {
  const where = [sql`1 = 1`];
  if (query.from !== undefined) {
    where.push(sql`r.date >= ${dayToInt(query.from)}`);
  }
  if (query.to !== undefined) {
    where.push(sql`r.date <= ${dayToInt(query.to)}`);
  }
  if (query.payeeIds !== undefined) {
    where.push(sql`r.payee_id IN (${inList(query.payeeIds)})`);
  }
  if (query.transaction !== undefined) {
    where.push(
      sql`r.id IN (SELECT receipt_id FROM receipt_payments WHERE transaction_id = ${query.transaction})`,
    );
  }
  if (query.query !== undefined && query.query.trim() !== "") {
    const like = `%${query.query.trim().toLowerCase()}%`;
    where.push(sql`(lower(coalesce(r.notes, '')) LIKE ${like} OR lower(coalesce(p.name, '')) LIKE ${like} OR lower(coalesce(r.printed_store, '')) LIKE ${like} OR EXISTS (
      SELECT 1 FROM receipt_lines l WHERE l.receipt_id = r.id
        AND (lower(l.text) LIKE ${like} OR lower(coalesce(l.code, '')) LIKE ${like} OR lower(coalesce(l.notes, '')) LIKE ${like})))`);
  }

  const ids = book.db
    .all<{ id: string }>(
      sql`SELECT r.id FROM receipts r LEFT JOIN payees p ON p.id = r.payee_id
         WHERE ${sql.join(where, sql` AND `)} ORDER BY r.date DESC, r.created_at DESC, r.rowid DESC`,
    )
    .map((row) => row.id);
  if (ids.length === 0) {
    return [];
  }
  const rows = byId(book.db.select().from(r.receipts).where(inArray(r.receipts.id, ids)).all());
  return ids.map((id) => defined(rows.get(id)));
};

export const listReceipts = (book: Book, query: ReceiptQuery) => {
  let list = summaries(book, receiptRows(book, query));
  if (query.unmatched === true) {
    list = list.filter((each) => !each.status.matched);
  }
  if (query.unbalanced === true) {
    list = list.filter((each) => !each.status.balanced);
  }
  if (query.uncategorized === true) {
    list = list.filter((each) => !each.status.categorized);
  }
  if (query.unapplied === true) {
    list = list.filter((each) => each.status.matched && !each.status.applied);
  }
  const offset = query.offset ?? 0;
  return { receipts: list.slice(offset, offset + (query.limit ?? 100)), total: list.length };
};

export const receiptAppliedTransactions = (
  book: Book,
  transactionIds: readonly string[],
): Set<string> => {
  if (transactionIds.length === 0) {
    return new Set();
  }
  const wanted = new Set(transactionIds);
  const receiptIds = book.db
    .select({ id: r.receiptPayments.receiptId, transactionId: r.receiptPayments.transactionId })
    .from(r.receiptPayments)
    .all()
    .flatMap((row) => (wanted.has(row.transactionId) ? [row.id] : []));
  if (receiptIds.length === 0) {
    return new Set();
  }
  const loaded = load(
    book,
    book.db.select().from(r.receipts).where(inArray(r.receipts.id, receiptIds)).all(),
  );
  return new Set(transactionIds.filter((id) => paymentApplied(loaded, id)));
};
