import { Predicate, Schema } from "effect";
import type { SankeyReport, TimeFrameMode } from "./types.ts";
import type { MonthResult } from "@reeve/contract/rules";
import {
  dayToInt,
  firstDay,
  intToDay,
  lastDay,
  monthOf,
  monthRange,
  nextMonth,
  prevMonth,
  today,
} from "@reeve/contract/rules";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import { computeMonths } from "../budget/view.ts";
import { categoryRows } from "./context.ts";
import type { CategoryRow } from "./context.ts";
import { resolveTimeFrame } from "./dates.ts";
import { allOf, readLines, sqlOf, transactionBounds, whereOf } from "./lines.ts";
import type { Condition, ConditionsOp } from "./lines.ts";
import {
  aggregateTransferPairs,
  buildSankeyData,
  createBudgetGraph,
  createTransactionsGraph,
  SpecialNodeKeys,
} from "./sankey-graph.ts";
import type { CategoryEntry, CategoryGroupOrder, GraphLayer, SortMode } from "./sankey-graph.ts";
import { defined } from "../defined.ts";

const CategoryTotal = rowReader(
  Schema.Struct({
    category_id: Schema.NullOr(Schema.String),
    account_id: Schema.String,
    account_name: Schema.String,
    payee_id: Schema.NullOr(Schema.String),
    payee_name: Schema.NullOr(Schema.String),
    amount: Schema.Finite,
  }),
);

const TransferLine = rowReader(
  Schema.Struct({
    tid: Schema.String,
    account_id: Schema.String,
    account_name: Schema.String,
    transfer_account: Schema.String,
    amount: Schema.Finite,
  }),
);

export type SankeyView = "spent" | "budgeted";

const STARTING_BALANCES = "starting_balances";

const OTHER_INCOME = "other_income";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthLabel = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

export const boundMonthRange = (
  earliest: string,
  latest: string,
  start: string,
  end: string,
): [string, string] => {
  const bound = (month: string) => {
    if (month < earliest) {
      return earliest;
    }

    if (month > latest) {
      return latest;
    }

    return month;
  };

  const from = bound(start);
  const to = bound(end);

  return [from, to < from ? from : to];
};

export const availableLayers = (view: SankeyView): GraphLayer[] =>
  (["payee", "income_category", "account", "budget", "category_group", "category"] as const).filter(
    (layer) => (view === "budgeted" ? layer !== "payee" : layer !== "budget"),
  );

interface LayerRange {
  readonly from: GraphLayer;
  readonly to: GraphLayer;
}

export const defaultLayerRange = (view: SankeyView): LayerRange => ({
  from: view === "budgeted" ? "income_category" : "payee",
  to: "category",
});

interface BudgetCategory {
  readonly id: string;
  readonly name: string;
}

interface BudgetGroup {
  readonly id: string;
  readonly name: string;
  readonly isIncome: boolean;
  readonly categories: readonly BudgetCategory[];
}

const matchesString = (id: string, name: string, condition: Condition): boolean => {
  const { op, value } = condition;

  switch (op) {
    case "is": {
      return id === value;
    }

    case "isNot": {
      return id !== value;
    }

    case "oneOf": {
      return Array.isArray(value) && value.includes(id);
    }

    case "notOneOf": {
      return !Array.isArray(value) || !value.includes(id);
    }

    case "contains": {
      return Predicate.isString(value) && name.toLowerCase().includes(value.toLowerCase());
    }

    case "doesNotContain": {
      return Predicate.isString(value) && !name.toLowerCase().includes(value.toLowerCase());
    }

    case "matches": {
      if (!Predicate.isString(value) || value.length > 256) {
        return false;
      }

      try {
        const regex =
          value.startsWith("/") && value.lastIndexOf("/") > 0
            ? // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
              new RegExp(value.slice(1, value.lastIndexOf("/")), "i")
            : // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
              new RegExp(value, "i");

        return regex.test(name);
      } catch {
        return false;
      }
    }

    default: {
      return false;
    }
  }
};

export const filterCategoryGroups = <G extends BudgetGroup>(
  groups: readonly G[],
  conditions: readonly Condition[],
  op: ConditionsOp,
): G[] => {
  const byCategory = conditions.filter((condition) => condition.field === "category");
  const byGroup = conditions.filter((condition) => condition.field === "category_group");

  if (byCategory.length === 0 && byGroup.length === 0) {
    return [...groups];
  }

  const keeps = (category: BudgetCategory, group: G) => {
    const cat = (condition: Condition) => matchesString(category.id, category.name, condition);
    const grp = (condition: Condition) => matchesString(group.id, group.name, condition);

    if (op === "or") {
      return byCategory.some(cat) || byGroup.some(grp);
    }

    return byCategory.every(cat) && byGroup.every(grp);
  };

  return groups.flatMap((group) => {
    const categories = group.categories.filter((category) => keeps(category, group));

    return categories.length === 0 ? [] : [{ ...group, categories }];
  });
};

const groupsOf = (rows: readonly CategoryRow[]): BudgetGroup[] =>
  [...Map.groupBy(rows, (row) => row.group_id).values()].map((own) => ({
    id: defined(own[0]).group_id,
    name: defined(own[0]).group_name,
    isIncome: defined(own[0]).is_income === 1,
    categories: own.map((row) => ({ id: row.id, name: row.name })),
  }));

const envelope = (result: MonthResult | undefined) =>
  result?.summary.type === "envelope" ? result.summary : undefined;

const budgetedEntries = (
  book: Book,
  start: string,
  end: string,
  rows: readonly CategoryRow[],
  conditions: readonly Condition[],
  op: ConditionsOp,
) => {
  const computed = computeMonths(book, nextMonth(end));
  const months = monthRange(start, end).map((month) => computed.months.get(month));

  const totals = new Map<string, { budgeted: number; spent: number }>();
  let otherIncome = 0;
  const incomeIds = new Set(rows.flatMap((row) => (row.is_income === 1 ? [row.id] : [])));

  for (const result of months) {
    if (result === undefined) {
      continue;
    }

    let categoryIncome = 0;

    for (const row of result.categories) {
      const total = totals.get(row.id) ?? { budgeted: 0, spent: 0 };
      totals.set(row.id, {
        budgeted: total.budgeted + row.budgeted,
        spent: total.spent + row.spent,
      });

      if (incomeIds.has(row.id)) {
        categoryIncome += row.spent;
      }
    }

    otherIncome += result.summary.income - categoryIncome;
  }

  const filtered = filterCategoryGroups(groupsOf(rows), conditions, op);

  const data: CategoryEntry[] = filtered.flatMap((group) =>
    group.categories.flatMap((category) => {
      const total = totals.get(category.id) ?? { budgeted: 0, spent: 0 };
      const value = group.isIncome ? total.spent : total.budgeted;

      if (value === 0) {
        return [];
      }

      return [
        {
          categoryGroup: group.name,
          categoryGroupId: group.id,
          category: category.name,
          categoryId: category.id,
          isIncome: group.isIncome,
          isNegative: value < 0,
          value,
        },
      ];
    }),
  );

  const categoryFilters = conditions.some(
    (condition) => condition.field === "category" || condition.field === "category_group",
  );

  if (otherIncome !== 0 && !categoryFilters) {
    data.push({
      categoryGroup: "Income",
      categoryGroupId: OTHER_INCOME,
      category: "Other income",
      categoryId: OTHER_INCOME,
      isIncome: true,
      isNegative: otherIncome < 0,
      value: otherIncome,
    });
  }

  const toBudget = envelope(months.at(-1))?.toBudget ?? 0;
  const next = envelope(computed.months.get(nextMonth(end)));

  return {
    data,
    aggregated: {
      toBudget,
      fromPreviousMonth: envelope(months[0])?.fromLastMonth ?? 0,
      lastMonthOverspent: months.reduce(
        (sum, result) => sum + (envelope(result)?.lastMonthOverspent ?? 0),
        0,
      ),
      forNextMonth: (next?.fromLastMonth ?? 0) - toBudget,
      previousMonthLabel: monthLabel(prevMonth(start)),
      nextMonthLabel: monthLabel(nextMonth(end)),
    },
  };
};

const spentEntries = (
  book: Book,
  start: string,
  end: string,
  rows: readonly CategoryRow[],
  conditions: readonly Condition[],
  op: ConditionsOp,
  groupAccounts: boolean,
): CategoryEntry[] => {
  const filters = whereOf(conditions, op);

  const inRange = sqlOf(
    "l.date >= ? AND l.date <= ?",
    dayToInt(firstDay(start)),
    dayToInt(lastDay(end)),
  );

  const amounts = readLines(
    book,
    CategoryTotal,
    `CASE WHEN l.category_id IS NULL THEN '${STARTING_BALANCES}' ELSE l.category_id END AS category_id,
     l.account_id, l.account_name, l.payee_id, l.payee_name, sum(l.amount) AS amount`,
    allOf(
      filters,
      inRange,
      sqlOf(
        "(l.category_id IS NOT NULL OR (l.category_income = 1 AND l.transfer_account IS NULL AND l.on_budget = 1))",
      ),
    ),
    "GROUP BY 1, l.account_id, l.payee_id",
  );

  const byId = new Map(rows.map((row) => [row.id, row]));

  const sums = new Map<
    string,
    { row: (typeof amounts)[number]; category: CategoryRow | undefined; amount: number }
  >();

  for (const row of amounts) {
    const category = byId.get(row.category_id ?? "");

    if (category === undefined && row.category_id !== STARTING_BALANCES) {
      continue;
    }

    const isIncome = category === undefined || category.is_income === 1;
    const key = [row.category_id, row.account_id, isIncome ? (row.payee_id ?? "") : ""].join("|");
    const sum = sums.get(key);

    if (sum === undefined) {
      sums.set(key, { row, category, amount: row.amount });
    } else {
      sum.amount += row.amount;
    }
  }

  const entries = [...sums.values()].map(({ row, category, amount }): CategoryEntry => {
    const opening = category === undefined;

    return {
      categoryGroup: category?.group_name ?? "Income",
      categoryGroupId: category?.group_id ?? STARTING_BALANCES,
      category: category?.name ?? "Starting Balances",
      categoryId: defined(row.category_id),
      value: Math.abs(amount),
      isIncome: opening || category.is_income === 1,
      isNegative: amount < 0,
      accountId: groupAccounts ? SpecialNodeKeys.AllAccounts : row.account_id,
      accountName: groupAccounts ? SpecialNodeKeys.AllAccounts : row.account_name,
      payeeId: row.payee_id ?? (opening ? "starting_balance" : ""),
      payeeName: row.payee_name ?? (opening ? "Starting Balance" : ""),
    };
  });

  const order = new Map([...rows.map((row) => row.id), STARTING_BALANCES].map((id, i) => [id, i]));

  return entries.toSorted(
    (a, b) => (order.get(a.categoryId) ?? 0) - (order.get(b.categoryId) ?? 0),
  );
};

const transfers = (
  book: Book,
  start: string,
  end: string,
  conditions: readonly Condition[],
  op: ConditionsOp,
) =>
  aggregateTransferPairs(
    readLines(
      book,
      TransferLine,
      "l.tid, l.account_id, l.account_name, l.transfer_account, l.amount",
      allOf(
        whereOf(conditions, op),
        sqlOf(
          "l.date >= ? AND l.date <= ? AND l.transfer_account IS NOT NULL AND l.on_budget = 1",
          dayToInt(firstDay(start)),
          dayToInt(lastDay(end)),
        ),
      ),
    ).map((row) => ({
      id: `${row.tid}:${row.account_id}`,
      transferId: `${row.tid}:${row.transfer_account}`,
      accountId: row.account_id,
      accountName: row.account_name,
      amount: row.amount,
    })),
  );

export interface SankeyInput {
  readonly start?: string;
  readonly end?: string;
  readonly mode?: TimeFrameMode;
  readonly view?: SankeyView;
  readonly topN?: number;
  readonly categorySort?: SortMode;
  readonly groupAccounts?: boolean;
  readonly showTransfers?: boolean;
  readonly layerFrom?: GraphLayer;
  readonly layerTo?: GraphLayer;
  readonly conditions?: readonly Condition[];
  readonly conditionsOp?: ConditionsOp;
}

export const sankeyReport = (book: Book, input: SankeyInput): SankeyReport => {
  const view = input.view ?? "spent";
  const { earliest, latest } = transactionBounds(book);

  const range = resolveTimeFrame(
    input.start,
    input.end,
    input.mode ?? "static",
    latest === null ? null : intToDay(latest),
  );

  const [start, end] = boundMonthRange(
    monthOf(earliest === null ? today() : intToDay(earliest)),
    monthOf(latest === null ? today() : intToDay(latest)),
    monthOf(range.start),
    monthOf(range.end),
  );

  const conditions = input.conditions ?? [];
  const op = input.conditionsOp ?? "and";
  const groupAccounts = input.groupAccounts ?? false;
  const rows = categoryRows(book);

  const graph =
    view === "budgeted"
      ? (({ data, aggregated }) => createBudgetGraph(data, aggregated))(
          budgetedEntries(book, start, end, rows, conditions, op),
        )
      : createTransactionsGraph(
          spentEntries(book, start, end, rows, conditions, op, groupAccounts),
          input.showTransfers === true ? transfers(book, start, end, conditions, op) : [],
          groupAccounts,
        );

  const layers = availableLayers(view);
  const fallback = defaultLayerRange(view);

  const from =
    input.layerFrom !== undefined && layers.includes(input.layerFrom)
      ? input.layerFrom
      : fallback.from;

  const to =
    input.layerTo !== undefined && layers.includes(input.layerTo) ? input.layerTo : fallback.to;

  const [layerFrom, layerTo] =
    layers.indexOf(from) < layers.indexOf(to) ? [from, to] : [fallback.from, fallback.to];

  const order: CategoryGroupOrder[] = groupsOf(rows);

  const data = buildSankeyData(
    graph,
    Math.max(1, input.topN ?? 15),
    order,
    input.categorySort ?? "per-group",
    layerFrom,
    layerTo,
  );

  return { start, end, view, layerFrom, layerTo, ...data };
};
