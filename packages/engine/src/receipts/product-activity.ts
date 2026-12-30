import {
  allocate,
  baseQuantity,
  isUnit,
  nearestInTree,
  normalizeText,
  pricePerBase,
  words,
} from "@reeve/contract/receipts";
import type { PricedLine, ProductMeasure, Unit } from "@reeve/contract/receipts";
import { addDays, addMonths, daysBetween, intToDay, monthOf } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import { notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { inList } from "../ledger/sql.ts";
import { currentDay } from "../rules/dates.ts";
import {
  effectiveItemCategory,
  loadContext,
  productItemCategory,
  productSubtree,
} from "./context.ts";
import type { Context } from "./context.ts";
import { priceChanges } from "./prices.ts";
import * as r from "./schema.ts";
import { defined } from "../defined.ts";

const TREND_MONTHS = 12;

const RECENT_PRICES = 16;

const LISTED_MOVERS = 5;

const unitOf = (value: string | null): Unit | null =>
  value !== null && isUnit(value) ? value : null;

interface LineRow {
  readonly id: string;
  readonly receipt_id: string;
  readonly total: number;
  readonly date: number;
  readonly payee_id: string | null;
  readonly text: string;
  readonly code: string | null;
  readonly quantity: number;
  readonly unit: string | null;
  readonly line_total: number;
  readonly pack_size: number | null;
  readonly product_id: string | null;
  readonly item_category_id: string | null;
  readonly budget_category_id: string | null;
}

const LINE_COLUMNS = sql`l.id, l.receipt_id, r.total, r.date, r.payee_id, l.text, l.code, l.quantity,
  l.unit, l.line_total, l.pack_size, l.product_id, l.item_category_id, l.budget_category_id`;

const LINE_ORDER = sql`ORDER BY r.date, r.created_at, r.id, l.position`;

const sharesOf = (lines: readonly LineRow[]) => {
  const shares = new Map<string, number>();

  for (const own of Map.groupBy(lines, (line) => line.receipt_id).values()) {
    const split = allocate(
      defined(own[0]).total,
      own.map((line) => line.line_total),
    );

    for (const [index, line] of own.entries()) {
      shares.set(line.id, defined(split[index]));
    }
  }

  return shares;
};

const measureIn = (context: Context, productId: string, lineProduct: string): ProductMeasure => {
  const sized = nearestInTree(
    lineProduct,
    (id) => context.products.get(id)?.parentId,
    (id) => {
      const row = context.products.get(id);

      return row?.size !== undefined && row?.size !== null && row.sizeUnit !== null ? row : null;
    },
  );

  return {
    unit: unitOf(context.products.get(productId)?.unit ?? null) ?? "piece",
    size: sized?.size ?? null,
    sizeUnit: unitOf(sized?.sizeUnit ?? null),
  };
};

const pricedLine = (line: LineRow): PricedLine => ({
  quantity: line.quantity,
  unit: unitOf(line.unit),
  lineTotal: line.line_total,
  packSize: line.pack_size,
});

const lineage = (context: Context, id: string): string[] => {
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

const trendMonths = (today: string) =>
  Array.from({ length: TREND_MONTHS }, (_, index) =>
    addMonths(monthOf(today), index + 1 - TREND_MONTHS),
  );

const addTo = <Key, Value>(map: Map<Key, Set<Value>>, key: Key, value: Value) =>
  map.set(key, (map.get(key) ?? new Set<Value>()).add(value));

type AliasRow = typeof r.productAliases.$inferSelect;

const duplicatesOf = (context: Context, aliases: readonly AliasRow[]) => {
  const active = [...context.products.values()].filter((row) => !row.archived);
  const activeIds = new Set(active.map((row) => row.id));
  const groups = new Map<string, Set<string>>();

  for (const row of active) {
    const name = words(row.name).join(" ");

    if (name !== "") {
      addTo(groups, `name|${name}`, row.id);
    }
  }

  for (const alias of aliases) {
    if (!alias.rejected && activeIds.has(alias.productId)) {
      addTo(groups, `alias|${alias.payeeId}|${alias.key}|${alias.code}`, alias.productId);
    }
  }

  const duplicates = new Map<string, Set<string>>();

  for (const ids of groups.values()) {
    if (ids.size < 2) {
      continue;
    }

    for (const id of ids) {
      const above = lineage(context, id);

      for (const other of ids) {
        if (!above.includes(other) && !lineage(context, other).includes(id)) {
          addTo(duplicates, id, other);
        }
      }
    }
  }

  return duplicates;
};

export const namedBy = (context: Context, aliases: readonly AliasRow[]) => {
  const names = new Map<string, Set<string>>();

  for (const row of context.products.values()) {
    if (!row.archived) {
      addTo(names, normalizeText(row.name), row.id);
    }
  }

  const byKey = Map.groupBy(aliases, (alias) => alias.key);

  const byCode = Map.groupBy(
    aliases.filter((alias) => alias.code !== null),
    (alias) => alias.code,
  );

  const seen = new Map<string, boolean>();

  return (line: Pick<LineRow, "text" | "code" | "payee_id">) => {
    const key = normalizeText(line.text);
    const scope = `${line.payee_id}|${key}|${line.code}`;
    const known = seen.get(scope);

    if (known !== undefined) {
      return known;
    }

    const scoped = [
      ...(byKey.get(key) ?? []),
      ...(line.code === null ? [] : (byCode.get(line.code) ?? [])),
    ].filter((alias) => alias.payeeId === null || alias.payeeId === line.payee_id);

    const rejected = new Set(scoped.flatMap((a) => (a.rejected ? [a.productId] : [])));

    const named = [
      ...(names.get(key) ?? []),
      ...scoped.flatMap((a) => (a.rejected ? [] : [a.productId])),
    ].some((id) => context.products.get(id)?.archived === false && !rejected.has(id));

    seen.set(scope, named);

    return named;
  };
};

interface Tally {
  spent: number;
  previousSpent: number;
  purchases: number;
  totalPurchases: number;
  lastBought: string | null;
}

const newTally = (): Tally => ({
  spent: 0,
  previousSpent: 0,
  purchases: 0,
  totalPurchases: 0,
  lastBought: null,
});

interface ActivityInput {
  readonly since?: string;
  readonly compareTo?: "previous" | "average";
}

const moversOf = (book: Book, context: Context, input: ActivityInput, today: string) => {
  const upToToday = { to: today, compareTo: input.compareTo ?? "average" };

  const changes = priceChanges(
    book,
    input.since === undefined ? upToToday : { ...upToToday, from: input.since },
  ).map((change) => ({
    id: change.productId,
    name: change.product,
    unit: change.unit,
    before: change.before,
    latest: defined(change.latest.pricePerBase),
    changePct: change.changePct,
    date: change.latest.date,
    payee: change.latest.payee,
  }));

  const active = changes.filter((each) => context.products.get(each.id)?.archived === false);
  const dearer = active.filter((each) => each.changePct > 0);
  const cheaper = active.filter((each) => each.changePct < 0);

  return {
    changes: new Map(changes.map((each) => [each.id, each])),
    movers: {
      dearer: dearer.slice(0, LISTED_MOVERS),
      cheaper: cheaper.slice(0, LISTED_MOVERS),
      dearerCount: dearer.length,
      cheaperCount: cheaper.length,
    },
  };
};

interface Purchase {
  readonly line: LineRow;
  readonly day: string;
  readonly share: number;
}

const allPurchases = (book: Book): Purchase[] => {
  const lines = book.db.all<LineRow>(
    sql`SELECT ${LINE_COLUMNS} FROM receipts r JOIN receipt_lines l ON l.receipt_id = r.id ${LINE_ORDER}`,
  );

  const shares = sharesOf(lines);

  return lines.map((line) => ({
    line,
    day: intToDay(line.date),
    share: defined(shares.get(line.id)),
  }));
};

interface Periods {
  readonly isIn: (day: string) => boolean;
  readonly wasIn: (day: string) => boolean;
}

const periodsOf = (since: string | undefined, today: string): Periods => {
  if (since === undefined) {
    return { isIn: () => true, wasIn: () => false };
  }

  const previousSince = addDays(since, -(daysBetween(since, today) + 1));

  return {
    isIn: (day) => day >= since,
    wasIn: (day) => day >= previousSince && day < since,
  };
};

const sumsOf = (purchases: readonly Purchase[]) => {
  const products = new Set<string>();
  let spent = 0;
  let unassigned = 0;

  for (const { line, share } of purchases) {
    spent += share;

    if (line.product_id === null) {
      unassigned += 1;
    } else {
      products.add(line.product_id);
    }
  }

  return { products: products.size, spent, purchases: purchases.length, unassigned };
};

const monthlySums = (purchases: readonly Purchase[], today: string) => {
  const byMonth = Map.groupBy(purchases, ({ day }) => monthOf(day));

  return trendMonths(today).map((month) => ({ month, ...sumsOf(byMonth.get(month) ?? []) }));
};

const categorySums = (
  context: Context,
  purchases: readonly Purchase[],
  { isIn, wasIn }: Periods,
) => {
  const categories = new Map<
    string,
    { id: string | null; name: string; spent: number; previousSpent: number; lines: number }
  >();

  for (const { line, day, share } of purchases) {
    if (!isIn(day) && !wasIn(day)) {
      continue;
    }

    const category = effectiveItemCategory(context, {
      itemCategoryId: line.item_category_id,
      budgetCategoryId: line.budget_category_id,
      productId: line.product_id,
    });

    const group = categories.get(category ?? "") ?? {
      id: category,
      name:
        category === null ? "No item category" : (context.itemCategories.get(category)?.name ?? ""),
      spent: 0,
      previousSpent: 0,
      lines: 0,
    };

    if (isIn(day)) {
      group.spent += share;
      group.lines += 1;
    } else {
      group.previousSpent += share;
    }

    categories.set(category ?? "", group);
  }

  return [...categories.values()]
    .filter((group) => group.lines > 0)
    .toSorted((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
};

const count = (tally: Tally, { day, share }: Purchase, { isIn, wasIn }: Periods) => {
  tally.totalPurchases += 1;
  tally.lastBought = day;

  if (isIn(day)) {
    tally.spent += share;
    tally.purchases += 1;
  } else if (wasIn(day)) {
    tally.previousSpent += share;
  }
};

const productTallies = (context: Context, purchases: readonly Purchase[], periods: Periods) => {
  const own = new Map([...context.products.keys()].map((id) => [id, newTally()]));
  const rolled = new Map([...context.products.keys()].map((id) => [id, newTally()]));
  const prices = new Map<string, { date: string; price: number }[]>();
  const unmeasured = new Map<string, number>();
  const lineages = new Map<string, string[]>();
  const measures = new Map<string, ProductMeasure>();

  for (const purchase of purchases) {
    const { line, day } = purchase;
    const productId = line.product_id;

    if (productId === null) {
      continue;
    }

    count(defined(own.get(productId)), purchase, periods);
    const above = lineages.get(productId) ?? lineage(context, productId);
    lineages.set(productId, above);

    for (const id of above) {
      count(defined(rolled.get(id)), purchase, periods);
      const key = `${id}|${productId}`;
      const measure = measures.get(key) ?? measureIn(context, id, productId);
      measures.set(key, measure);
      const price = pricePerBase(pricedLine(line), measure);

      if (price !== null && price > 0) {
        const series = prices.get(id) ?? [];
        series.push({ date: day, price });
        prices.set(id, series);
      } else if (id === productId && price === null && line.quantity > 0 && line.line_total > 0) {
        unmeasured.set(id, (unmeasured.get(id) ?? 0) + 1);
      }
    }
  }

  return { own, rolled, prices, unmeasured };
};

export const productActivity = (book: Book, input: ActivityInput) => {
  const today = currentDay();
  const { since } = input;
  const context = loadContext(book);
  const purchases = allPurchases(book);
  const periods = periodsOf(since, today);
  const { own, rolled, prices, unmeasured } = productTallies(context, purchases, periods);
  const inRange = purchases.filter(({ day }) => periods.isIn(day));
  const totals = sumsOf(inRange);
  const previous = sumsOf(purchases.filter(({ day }) => periods.wasIn(day)));

  const archived = sumsOf(
    inRange.filter(
      ({ line }) =>
        line.product_id !== null && context.products.get(line.product_id)?.archived === true,
    ),
  );

  const unassigned = purchases.flatMap(({ line }) => (line.product_id === null ? [line] : []));
  const unassignedSpent = sumsOf(inRange.filter(({ line }) => line.product_id === null)).spent;

  const { changes, movers } = moversOf(book, context, input, today);
  const aliases = book.db.select().from(r.productAliases).all();
  const duplicates = duplicatesOf(context, aliases);
  const kinds = Map.groupBy(context.products.values(), (row) => row.parentId);

  const aliasKeys = Map.groupBy(
    aliases.filter((alias) => !alias.rejected),
    (alias) => alias.productId,
  );

  const products = [...context.products.values()]
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map((row) => {
      const tally = defined(own.get(row.id));
      const change = changes.get(row.id);

      return {
        id: row.id,
        name: row.name,
        parentId: row.parentId,
        itemCategoryId: productItemCategory(context, row.id),
        unit: unitOf(row.unit) ?? "piece",
        size: row.size,
        sizeUnit: unitOf(row.sizeUnit),
        archived: row.archived,
        kinds: kinds.get(row.id)?.length ?? 0,
        spent: tally.spent,
        previousSpent: tally.previousSpent,
        purchases: tally.purchases,
        totalPurchases: tally.totalPurchases,
        rollup: defined(rolled.get(row.id)),
        prices: (prices.get(row.id) ?? []).slice(-RECENT_PRICES),
        change:
          change === undefined
            ? null
            : {
                before: change.before,
                latest: change.latest,
                changePct: change.changePct,
                date: change.date,
                payee: change.payee,
              },
        unmeasured: unmeasured.get(row.id) ?? 0,
        duplicates: [...(duplicates.get(row.id) ?? [])],
        aliases: (aliasKeys.get(row.id) ?? []).map((alias) => alias.key),
      };
    });

  const isNamed = namedBy(context, aliases);
  const active = products.filter((row) => !row.archived);

  return {
    products,
    earliest: purchases[0]?.day ?? null,
    summary: {
      products: totals.products,
      spent: totals.spent,
      purchases: totals.purchases,
      unassignedSpent,
      archivedSpent: archived.spent,
      archivedProducts: archived.products,
      previous:
        since === undefined
          ? null
          : {
              products: previous.products,
              spent: previous.spent,
              purchases: previous.purchases,
            },
    },
    months: monthlySums(purchases, today),
    movers,
    categories: categorySums(context, purchases, periods),
    attention: {
      unassigned: unassigned.length,
      named: unassigned.filter(isNamed).length,
      uncategorized: active.filter((row) => row.itemCategoryId === null && row.totalPurchases > 0)
        .length,
      duplicates: active.filter((row) => row.duplicates.length > 0).length,
      unmeasured: active.filter((row) => row.unmeasured > 0).length,
    },
  };
};

export const productSummary = (book: Book, id: string) => {
  const context = loadContext(book);
  const product = context.products.get(id) ?? notFound("product", id);
  const ids = [...productSubtree(context, id)];

  const lines = book.db.all<LineRow>(
    sql`SELECT ${LINE_COLUMNS} FROM receipts r JOIN receipt_lines l ON l.receipt_id = r.id
       WHERE r.id IN (SELECT receipt_id FROM receipt_lines WHERE product_id IN (${inList(ids)}))
       ${LINE_ORDER}`,
  );

  const shares = sharesOf(lines);
  const subtree = new Set(ids);
  const mine = lines.filter((line) => line.product_id !== null && subtree.has(line.product_id));

  const children = [...context.products.values()]
    .filter((row) => row.parentId === id)
    .toSorted((a, b) => a.name.localeCompare(b.name));

  const branchOf = new Map(
    children.flatMap((child) =>
      [...productSubtree(context, child.id)].map((each) => [each, child.id] as const),
    ),
  );

  const branches = new Map(children.map((child) => [child.id, newTally()]));

  const months = new Map(
    trendMonths(currentDay()).map((month) => [
      month,
      { month, spent: 0, purchases: 0, quantity: 0 },
    ]),
  );

  let spent = 0;
  let quantity = 0;
  let unmeasured = 0;

  for (const line of mine) {
    const day = intToDay(line.date);
    const share = defined(shares.get(line.id));
    const amount = baseQuantity(pricedLine(line), measureIn(context, id, defined(line.product_id)));
    spent += share;

    if (amount === null) {
      unmeasured += 1;
    } else {
      quantity += amount;
    }

    const month = months.get(monthOf(day));

    if (month !== undefined) {
      month.spent += share;
      month.purchases += 1;
      month.quantity += amount ?? 0;
    }

    const branch = branches.get(branchOf.get(defined(line.product_id)) ?? "");

    if (branch !== undefined) {
      branch.spent += share;
      branch.purchases += 1;
      branch.lastBought = day;
    }
  }

  const days = [...new Set(mine.map((line) => intToDay(line.date)))];
  const first = days[0] ?? null;
  const last = days.at(-1) ?? null;

  return {
    unit: unitOf(product.unit) ?? "piece",
    spent,
    purchases: mine.length,
    firstBought: first,
    lastBought: last,
    intervalDays:
      days.length < 3
        ? null
        : Math.round((daysBetween(defined(first), defined(last)) / (days.length - 1)) * 10) / 10,
    quantity: Math.round(quantity * 1000) / 1000,
    unmeasured,
    months: [...months.values()].map((month) => ({
      ...month,
      quantity: Math.round(month.quantity * 1000) / 1000,
    })),
    kinds: children.map((child) => {
      const tally = defined(branches.get(child.id));

      return {
        id: child.id,
        name: child.name,
        archived: child.archived,
        spent: tally.spent,
        purchases: tally.purchases,
        lastBought: tally.lastBought,
      };
    }),
  };
};
