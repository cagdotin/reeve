import type {
  ReceiptCheck,
  ReceiptOverview,
  ReceiptSort,
  ReceiptSummary,
} from "@reeve/contract/catalog";
import { allocate, lineMismatch, RECEIPT_STAGES, receiptStage } from "@reeve/contract/receipts";
import type { ReceiptStage } from "@reeve/contract/receipts";
import { dayToInt, intToDay, monthOf } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { currentDay, subDays } from "../rules/dates.ts";
import { effectiveItemCategory, itemSubtree, loadContext } from "./context.ts";
import type { Context } from "./context.ts";
import { likelyPaid } from "./matching.ts";
import * as r from "./schema.ts";
import { listReceipts, summaries } from "./view.ts";
import { defined } from "../defined.ts";
import type { BookInput } from "../handler.ts";
import { periodsOf, trendMonths } from "../ledger/periods.ts";

const OLD_DAYS = 30;

const NO_STORE = "No store";

const NO_ITEM_CATEGORY = "No item category";

interface Line {
  readonly receiptId: string;
  readonly lineTotal: number;
  readonly quantity: number;
  readonly unitPrice: number | null;
  readonly itemCategoryId: string | null;
  readonly productId: string | null;
  readonly budgetCategoryId: string | null;
}

const allLines = (book: Book): Line[] =>
  book.db
    .select({
      receiptId: r.receiptLines.receiptId,
      lineTotal: r.receiptLines.lineTotal,
      quantity: r.receiptLines.quantity,
      unitPrice: r.receiptLines.unitPrice,
      itemCategoryId: r.receiptLines.itemCategoryId,
      productId: r.receiptLines.productId,
      budgetCategoryId: r.receiptLines.budgetCategoryId,
    })
    .from(r.receiptLines)
    .orderBy(r.receiptLines.receiptId, r.receiptLines.position)
    .all();

const mismatchedReceipts = (lines: readonly Line[]) =>
  new Set(lines.flatMap((line) => (lineMismatch(line) === null ? [] : [line.receiptId])));

interface CheckFacts {
  readonly mismatched: ReadonlySet<string>;
  readonly paymentFound: ReadonlySet<string>;
  readonly oldBefore: string;
}

const FAILS: Readonly<
  Record<ReceiptCheck, (receipt: ReceiptSummary, facts: CheckFacts) => boolean>
> = {
  off: ({ status }) => !status.balanced && status.lineCount > 0,
  no_lines: ({ status }) => status.lineCount === 0,
  no_payment: ({ status }) => !status.matched,
  payment_found: ({ id }, { paymentFound }) => paymentFound.has(id),
  uncategorized_lines: ({ status }) => status.uncategorizedLines > 0,
  unapplied: ({ status }) => status.matched && status.categorized && !status.applied,
  possible_duplicate: ({ duplicates }) => duplicates.length > 0,
  line_mismatch: ({ id }, { mismatched }) => mismatched.has(id),
  old: ({ status, date }, { oldBefore }) => receiptStage(status) !== "finished" && date < oldBefore,
};

const unpaidIds = (receipts: readonly ReceiptSummary[]) =>
  receipts.flatMap(({ id, status }) => (status.matched ? [] : [id]));

const firstTransaction = (book: Book) => {
  const { day } = book.db.get<{ day: number | null }>(
    sql`SELECT min(date) AS day FROM transactions`,
  ) ?? { day: null };
  return day === null ? null : intToDay(day);
};

const compareBy: Record<ReceiptSort, (a: ReceiptSummary, b: ReceiptSummary) => number> = {
  date: (a, b) => a.date.localeCompare(b.date),
  store: (a, b) => (a.payee ?? "").localeCompare(b.payee ?? ""),
  lines: (a, b) => a.status.lineCount - b.status.lineCount,
  total: (a, b) => a.total - b.total,
  progress: (a, b) =>
    RECEIPT_STAGES.indexOf(receiptStage(a.status)) - RECEIPT_STAGES.indexOf(receiptStage(b.status)),
};

const receiptsInCategory = (book: Book, id: string | null): Set<string> => {
  const context = loadContext(book);
  const subtree = id === null ? null : itemSubtree(context, id);
  return new Set(
    allLines(book)
      .filter((line) => {
        const own = effectiveItemCategory(context, line);
        return subtree === null ? own === null : own !== null && subtree.has(own);
      })
      .map((line) => line.receiptId),
  );
};

export const receiptPage = (book: Book, input: BookInput<"list_receipts">) => {
  const {
    noStore = false,
    stage,
    check,
    itemCategoryId,
    noItemCategory = false,
    sort = "date",
    descending = sort === "date",
    limit = 100,
    offset = 0,
    payeeIds,
    ...filters
  } = input;
  const unpaged = { ...filters, limit: Number.MAX_SAFE_INTEGER };
  let list = listReceipts(
    book,
    payeeIds === undefined || noStore ? unpaged : { ...unpaged, payeeIds },
  ).receipts;

  if (noStore) {
    const stores = new Set(payeeIds);
    list = list.filter((each) => each.payeeId === null || stores.has(each.payeeId));
  }

  if (stage !== undefined) {
    list = list.filter((each) => {
      const at = receiptStage(each.status);
      return stage === "unfinished" ? at !== "finished" : at === stage;
    });
  }

  if (check !== undefined) {
    const mismatched =
      check === "line_mismatch" ? mismatchedReceipts(allLines(book)) : new Set<string>();
    const oldBefore = subDays(currentDay(), OLD_DAYS);
    const paymentFound =
      check === "payment_found" ? likelyPaid(book, unpaidIds(list)) : new Set<string>();
    list = list.filter((each) => FAILS[check](each, { mismatched, oldBefore, paymentFound }));
  }

  if (itemCategoryId !== undefined) {
    const within = receiptsInCategory(book, itemCategoryId);
    list = list.filter((each) => within.has(each.id));
  }

  if (noItemCategory) {
    const within = receiptsInCategory(book, null);
    list = list.filter((each) => within.has(each.id));
  }
  const compare = compareBy[sort];
  const sorted = list.toSorted((a, b) => (descending ? compare(b, a) : compare(a, b)));
  const page = sorted.slice(offset, offset + limit);
  const found = likelyPaid(book, unpaidIds(page));
  return {
    receipts: page.map((each) => ({ ...each, paymentFound: found.has(each.id) })),
    total: sorted.length,
  };
};

const periodOf = (receipts: readonly ReceiptSummary[]) => {
  const purchases = receipts.filter((each) => each.total > 0);
  const paid = purchases.reduce((sum, each) => sum + each.total, 0);
  const refunds = receipts
    .filter((each) => each.total < 0)
    .reduce((sum, each) => sum - each.total, 0);
  return {
    receipts: receipts.length,
    spent: paid - refunds,
    refunds,
    purchases: purchases.length,
    average: purchases.length === 0 ? 0 : Math.round(paid / purchases.length),
  };
};

const rootOf = (context: Context, id: string | null): string | null => {
  if (id === null) {
    return null;
  }
  const seen = new Set<string>();
  let at = id;
  for (;;) {
    const parent = context.itemCategories.get(at)?.parentId ?? null;
    if (parent === null || seen.has(parent)) {
      return at;
    }
    seen.add(at);
    at = parent;
  }
};

const categoryName = (context: Context, id: string | null) =>
  id === null ? NO_ITEM_CATEGORY : (context.itemCategories.get(id)?.name ?? "");

interface CategoryShare {
  readonly date: string;
  readonly root: string | null;
  readonly spent: number;
}

const categoryShares = (
  context: Context,
  receipts: readonly ReceiptSummary[],
  lines: readonly Line[],
): CategoryShare[] => {
  const byReceipt = Map.groupBy(lines, (line) => line.receiptId);
  return receipts.flatMap((receipt) => {
    const own = byReceipt.get(receipt.id) ?? [];
    const shares = allocate(
      receipt.total,
      own.map((line) => line.lineTotal),
    );

    return own.map((line, index) => ({
      date: receipt.date,
      root: rootOf(context, effectiveItemCategory(context, line)),
      spent: defined(shares[index]),
    }));
  });
};

const sumBy = <A>(rows: readonly A[], value: (row: A) => number) =>
  rows.reduce((sum, row) => sum + value(row), 0);

const inDays = (since: string | undefined, until: string | undefined) =>
  sql`t.date >= ${since === undefined ? 0 : dayToInt(since)}
    AND t.date <= ${until === undefined ? Number.MAX_SAFE_INTEGER : dayToInt(until)}`;

const recordedSpending = (book: Book, since: string | undefined, until: string | undefined) => {
  const rows = book.db.all<{ payee: string | null; spent: number }>(
    sql`SELECT t.payee_id AS payee, sum(q.amount) AS spent
       FROM postings q
       JOIN accounts a ON a.id = q.account_id AND a.type = 'expense'
       JOIN transactions t ON t.id = q.transaction_id
       WHERE ${inDays(since, until)}
       GROUP BY t.payee_id`,
  );
  return new Map(rows.map((row) => [row.payee, row.spent]));
};

const coveredSpending = (book: Book, since: string | undefined, until: string | undefined) => {
  const rows = book.db.all<{ paid: number; spent: number }>(
    sql`SELECT sum(rp.amount) AS paid,
         (SELECT coalesce(sum(q.amount), 0) FROM postings q
          JOIN accounts a ON a.id = q.account_id AND a.type = 'expense'
          WHERE q.transaction_id = t.id) AS spent
       FROM receipt_payments rp JOIN transactions t ON t.id = rp.transaction_id
       WHERE ${inDays(since, until)}
       GROUP BY t.id`,
  );

  return sumBy(rows, ({ paid, spent }) =>
    Math.sign(paid) === Math.sign(spent)
      ? Math.sign(paid) * Math.min(Math.abs(paid), Math.abs(spent))
      : 0,
  );
};

export const receiptActivity = (
  book: Book,
  input: BookInput<"receipt_activity">,
): ReceiptOverview => {
  const { since, until } = input;
  const today = currentDay();
  const context = loadContext(book);
  const all = summaries(book, book.db.select().from(r.receipts).all()).toSorted((a, b) =>
    a.date.localeCompare(b.date),
  );
  const lines = allLines(book);
  const shares = categoryShares(context, all, lines);
  const { isIn, wasIn } = periodsOf(input, today);
  const inRangeReceipts = all.filter((each) => isIn(each.date));
  const previousReceipts = all.filter((each) => wasIn(each.date));
  const recorded = recordedSpending(book, since, until);
  const stageCount = (stage: ReceiptStage) =>
    inRangeReceipts.filter((each) => receiptStage(each.status) === stage).length;
  const stores = [...Map.groupBy(all, (each) => each.payeeId)]
    .flatMap(([id, own]) => {
      const current = own.filter((each) => isIn(each.date));
      const store = {
        id,
        name: defined(own[0]).payee ?? NO_STORE,
        spent: sumBy(current, (each) => each.total),
        previous: sumBy(
          own.filter((each) => wasIn(each.date)),
          (each) => each.total,
        ),
        receipts: current.length,
        recorded: id === null ? 0 : (recorded.get(id) ?? 0),
      };
      return store.receipts > 0 || store.previous !== 0 ? [store] : [];
    })
    .toSorted((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
  const lineCounts = new Map<string | null, number>();
  const rangeIds = new Set(inRangeReceipts.map((each) => each.id));
  for (const line of lines) {
    if (rangeIds.has(line.receiptId)) {
      const root = rootOf(context, effectiveItemCategory(context, line));
      lineCounts.set(root, (lineCounts.get(root) ?? 0) + 1);
    }
  }

  const categories = [...Map.groupBy(shares, (share) => share.root)]
    .flatMap(([id, own]) => {
      const category = {
        id,
        name: categoryName(context, id),
        spent: sumBy(
          own.filter((share) => isIn(share.date)),
          (share) => share.spent,
        ),
        previous: sumBy(
          own.filter((share) => wasIn(share.date)),
          (share) => share.spent,
        ),
        lines: lineCounts.get(id) ?? 0,
      };
      return category.lines > 0 || category.previous !== 0 ? [category] : [];
    })
    .toSorted((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
  const sharesByMonth = Map.groupBy(shares, (share) => monthOf(share.date));
  const receiptsByMonth = Map.groupBy(all, (each) => monthOf(each.date));
  const months = trendMonths(today).map((month) => {
    const own = receiptsByMonth.get(month) ?? [];
    const { receipts, spent, average } = periodOf(own);
    return {
      month,
      receipts,
      spent,
      average,
      unfinished: own.filter((each) => receiptStage(each.status) !== "finished").length,
      categories: [...Map.groupBy(sharesByMonth.get(month) ?? [], (share) => share.root)].map(
        ([id, parts]) => ({
          id,
          name: categoryName(context, id),
          spent: sumBy(parts, (part) => part.spent),
        }),
      ),
    };
  });
  const mismatched = mismatchedReceipts(lines);
  const oldBefore = subDays(today, OLD_DAYS);
  const paymentFound = likelyPaid(book, unpaidIds(all));
  const failing = (check: ReceiptCheck) =>
    all.filter((each) => FAILS[check](each, { mismatched, oldBefore, paymentFound }));
  const uncategorized = failing("uncategorized_lines");
  const named = new Map(
    all.flatMap((each) =>
      each.payeeId === null ? [] : [[each.payeeId, each.payee ?? ""] as const],
    ),
  );

  return {
    total: all.length,
    earliest: all[0]?.date ?? null,
    firstTransaction: firstTransaction(book),
    summary: {
      ...periodOf(inRangeReceipts),
      previous: since === undefined ? null : periodOf(previousReceipts),
    },
    months,
    pipeline: {
      balance: stageCount("balance"),
      match: stageCount("match"),
      categorize: stageCount("categorize"),
      apply: stageCount("apply"),
      finished: stageCount("finished"),
    },
    unfinished: all.filter((each) => receiptStage(each.status) !== "finished").length,
    stores,
    storeChoices: [...named]
      .map(([id, name]) => ({ id, name }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    categories,
    unitemized: sumBy(
      inRangeReceipts.filter((each) => each.status.lineCount === 0),
      (each) => each.total,
    ),
    coverage: {
      recorded: sumBy([...recorded.values()], (spent) => spent),
      covered: coveredSpending(book, since, until),
      unlinked: sumBy(inRangeReceipts, (each) =>
        each.total > 0 ? Math.max(0, each.total - each.status.paidAmount) : 0,
      ),
    },
    attention: {
      off: failing("off").length,
      offAmount: sumBy(failing("off"), (each) => Math.abs(each.status.difference)),
      noLines: failing("no_lines").length,
      noPayment: failing("no_payment").length,
      paymentFound: paymentFound.size,
      uncategorizedLines: uncategorized.length,
      uncategorizedLineCount: sumBy(uncategorized, (each) => each.status.uncategorizedLines),
      unapplied: failing("unapplied").length,
      possibleDuplicates: failing("possible_duplicate").length,
      lineMismatch: failing("line_mismatch").length,
      old: failing("old").length,
      oldDays: OLD_DAYS,
    },
  };
};
