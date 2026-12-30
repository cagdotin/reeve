import { allocate, isUnit, nearestInTree, pricePerBase } from "@reeve/contract/receipts";
import type { ProductMeasure, Unit } from "@reeve/contract/receipts";
import { addDays, daysBetween, dayToInt, intToDay } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import { notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { inList } from "../ledger/sql.ts";
import { effectiveItemCategory, itemSubtree, loadContext, productSubtree } from "./context.ts";
import type { Context, ProductRow } from "./context.ts";
import type { PricePoint } from "./types.ts";
import { defined } from "../defined.ts";

interface PurchaseRow {
  readonly line_id: string;
  readonly receipt_id: string;
  readonly product_id: string;
  readonly date: number;
  readonly payee_id: string | null;
  readonly payee: string | null;
  readonly quantity: number;
  readonly unit: string | null;
  readonly unit_price: number | null;
  readonly line_total: number;
  readonly pack_size: number | null;
  readonly created_at: number;
  readonly position: number;
}

const unitOf = (value: string | null): Unit | null =>
  value !== null && isUnit(value) ? value : null;

const purchases = (
  book: Book,
  productIds: readonly string[] | null,
  range: { readonly from?: string; readonly to?: string },
): PurchaseRow[] => {
  const where = [sql`l.product_id IS NOT NULL`];

  if (productIds !== null) {
    where.push(sql`l.product_id IN (${inList(productIds)})`);
  }

  if (range.from !== undefined) {
    where.push(sql`r.date >= ${dayToInt(range.from)}`);
  }

  if (range.to !== undefined) {
    where.push(sql`r.date <= ${dayToInt(range.to)}`);
  }

  return book.db.all<PurchaseRow>(
    sql`SELECT l.id AS line_id, r.id AS receipt_id, l.product_id, r.date, r.payee_id, p.name AS payee,
         l.quantity, l.unit, l.unit_price, l.line_total, l.pack_size, r.created_at, l.position
       FROM receipt_lines l JOIN receipts r ON r.id = l.receipt_id
       LEFT JOIN payees p ON p.id = r.payee_id
       WHERE ${sql.join(where, sql` AND `)}
       ORDER BY r.date, r.created_at, l.position`,
  );
};

const measure = (context: Context, product: ProductRow, lineProductId: string): ProductMeasure => {
  const sized = nearestInTree(
    lineProductId,
    (id) => context.products.get(id)?.parentId,
    (id) => {
      const row = context.products.get(id);

      return row?.size !== undefined && row?.size !== null && row.sizeUnit !== null ? row : null;
    },
  );

  return {
    unit: unitOf(product.unit) ?? "piece",
    size: sized?.size ?? null,
    sizeUnit: unitOf(sized?.sizeUnit ?? null),
  };
};

const point = (context: Context, product: ProductRow, row: PurchaseRow): PricePoint => ({
  lineId: row.line_id,
  receiptId: row.receipt_id,
  productId: row.product_id,
  date: intToDay(row.date),
  payeeId: row.payee_id,
  payee: row.payee,
  quantity: row.quantity,
  unit: unitOf(row.unit),
  lineTotal: row.line_total,
  unitPrice: row.unit_price,
  pricePerBase: pricePerBase(
    {
      quantity: row.quantity,
      unit: unitOf(row.unit),
      lineTotal: row.line_total,
      packSize: row.pack_size,
    },
    measure(context, product, row.product_id),
  ),
});

const productOf = (context: Context, id: string): ProductRow =>
  context.products.get(id) ?? notFound("product", id);

export const priceHistory = (
  book: Book,
  input: {
    readonly id: string;
    readonly includeChildren?: boolean;
    readonly from?: string;
    readonly to?: string;
  },
) => {
  const context = loadContext(book);
  const product = productOf(context, input.id);

  const ids =
    input.includeChildren === true ? [...productSubtree(context, product.id)] : [product.id];

  return {
    unit: unitOf(product.unit) ?? "piece",
    points: purchases(book, ids, input).map((row) => point(context, product, row)),
  };
};

export const lastPurchases = (book: Book, context: Context) => {
  const counts = new Map<string, number>();
  const last = new Map<string, PricePoint>();

  for (const row of purchases(book, null, {})) {
    counts.set(row.product_id, (counts.get(row.product_id) ?? 0) + 1);
    const product = context.products.get(row.product_id);

    if (product !== undefined) {
      last.set(row.product_id, point(context, product, row));
    }
  }

  return { counts, last };
};

const average = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0) / values.length;

const round = (value: number, places = 4) => Math.round(value * 10 ** places) / 10 ** places;

export const priceChanges = (
  book: Book,
  input: {
    readonly from?: string;
    readonly to?: string;
    readonly minChangePct?: number;
    readonly compareTo?: "previous" | "average";
  },
) => {
  const context = loadContext(book);
  const minimum = input.minChangePct ?? 1;

  const byProduct = Map.groupBy(
    purchases(book, null, input.to === undefined ? {} : { to: input.to }),
    (row) => row.product_id,
  );

  return [...byProduct]
    .flatMap(([productId, rows]) => {
      const product = context.products.get(productId);

      if (product === undefined) {
        return [];
      }

      const points = rows
        .map((row) => point(context, product, row))
        .filter((each) => (each.pricePerBase ?? 0) > 0);

      const latest = points.at(-1);

      if (latest === undefined || (input.from !== undefined && latest.date < input.from)) {
        return [];
      }

      const earlier = points.slice(0, -1);
      let before: number | undefined;

      if (input.compareTo === "average") {
        const windowStart =
          input.from === undefined
            ? undefined
            : addDays(input.from, -(daysBetween(input.from, input.to ?? latest.date) + 1));

        const prior = earlier.filter(
          (each) =>
            (input.from === undefined || each.date < input.from) &&
            (windowStart === undefined || each.date >= windowStart),
        );

        before =
          prior.length === 0 ? undefined : average(prior.map((each) => defined(each.pricePerBase)));
      } else {
        before = earlier.at(-1)?.pricePerBase ?? undefined;
      }

      if (before === undefined) {
        return [];
      }

      const changePct = round(((defined(latest.pricePerBase) - before) / before) * 100, 2);

      if (Math.abs(changePct) < minimum) {
        return [];
      }

      return [
        {
          productId,
          product: product.name,
          unit: unitOf(product.unit) ?? "piece",
          latest,
          before: round(before),
          changePct,
        },
      ];
    })
    .toSorted((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
};

export const cheapestStores = (book: Book, id: string) => {
  const context = loadContext(book);
  const product = productOf(context, id);

  const points = purchases(book, [...productSubtree(context, product.id)], {})
    .map((row) => point(context, product, row))
    .filter((each) => (each.pricePerBase ?? 0) > 0);

  return [...Map.groupBy(points, (each) => each.payeeId ?? "")]
    .map(([, group]) => {
      const latest = defined(group.at(-1));

      return {
        payeeId: latest.payeeId,
        payee: latest.payee,
        latest: defined(latest.pricePerBase),
        latestDate: latest.date,
        average: round(average(group.map((each) => defined(each.pricePerBase)))),
        purchases: group.length,
      };
    })
    .toSorted((a, b) => a.latest - b.latest || a.average - b.average);
};

interface SpendingLine {
  readonly receipt_id: string;
  readonly total: number;
  readonly payee_id: string | null;
  readonly payee: string | null;
  readonly line_id: string;
  readonly line_total: number;
  readonly product_id: string | null;
  readonly item_category_id: string | null;
  readonly budget_category_id: string | null;
}

interface SpendingInput {
  readonly from?: string;
  readonly to?: string;
  readonly groupBy: "item_category" | "product" | "store";
  readonly allocate?: boolean;
  readonly payeeId?: string;
  readonly itemCategoryId?: string;
}

const spendingLines = (book: Book, input: SpendingInput): SpendingLine[] => {
  const where = [sql`1 = 1`];

  if (input.from !== undefined) {
    where.push(sql`r.date >= ${dayToInt(input.from)}`);
  }

  if (input.to !== undefined) {
    where.push(sql`r.date <= ${dayToInt(input.to)}`);
  }

  if (input.payeeId !== undefined) {
    where.push(sql`r.payee_id = ${input.payeeId}`);
  }

  return book.db.all<SpendingLine>(
    sql`SELECT r.id AS receipt_id, r.total, r.payee_id, p.name AS payee, l.id AS line_id,
         l.line_total, l.product_id, l.item_category_id, l.budget_category_id
       FROM receipts r JOIN receipt_lines l ON l.receipt_id = r.id
       LEFT JOIN payees p ON p.id = r.payee_id
       WHERE ${sql.join(where, sql` AND `)} ORDER BY r.date, r.id, l.position`,
  );
};

const amountsOf = (rows: readonly SpendingLine[], allocated: boolean) => {
  const amounts = new Map<string, number>();

  for (const lines of Map.groupBy(rows, (row) => row.receipt_id).values()) {
    const totals = lines.map((line) => line.line_total);
    const shares = allocated ? allocate(defined(lines[0]).total, totals) : totals;

    for (const [index, line] of lines.entries()) {
      amounts.set(line.line_id, defined(shares[index]));
    }
  }

  return amounts;
};

interface SpendingGroup {
  readonly id: string | null;
  readonly name: string;
}

const spendingGroup = (
  context: Context,
  groupBy: SpendingInput["groupBy"],
  row: SpendingLine,
  itemCategory: string | null,
): SpendingGroup => {
  if (groupBy === "store") {
    return { id: row.payee_id, name: row.payee ?? "No store" };
  }

  if (groupBy === "product") {
    return {
      id: row.product_id,
      name:
        row.product_id === null ? "No product" : (context.products.get(row.product_id)?.name ?? ""),
    };
  }

  return {
    id: itemCategory,
    name:
      itemCategory === null
        ? "No item category"
        : (context.itemCategories.get(itemCategory)?.name ?? ""),
  };
};

export const itemSpending = (book: Book, input: SpendingInput) => {
  const context = loadContext(book);
  const rows = spendingLines(book, input);
  const amounts = amountsOf(rows, input.allocate !== false);

  const subtree =
    input.itemCategoryId === undefined ? null : itemSubtree(context, input.itemCategoryId);

  const groups = new Map<
    string,
    { id: string | null; name: string; amount: number; lines: number }
  >();

  let total = 0;

  for (const row of rows) {
    const itemCategory = effectiveItemCategory(context, {
      itemCategoryId: row.item_category_id,
      budgetCategoryId: row.budget_category_id,
      productId: row.product_id,
    });

    if (subtree !== null && (itemCategory === null || !subtree.has(itemCategory))) {
      continue;
    }

    const { id, name } = spendingGroup(context, input.groupBy, row, itemCategory);
    const amount = amounts.get(row.line_id) ?? 0;
    const group = groups.get(id ?? "") ?? { id, name, amount: 0, lines: 0 };
    group.amount += amount;
    group.lines += 1;
    groups.set(id ?? "", group);
    total += amount;
  }

  return {
    groups: [...groups.values()].toSorted(
      (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
    ),
    total,
  };
};
