import type { CustomReport, CustomReportResult } from "./types.ts";
import { Match, Schema } from "effect";
import type { AccountScope } from "@reeve/contract/catalog";
import {
  ALL_ACCOUNTS,
  addDays,
  addMonths,
  dayToInt,
  intToDay,
  monthOf,
  monthToInt,
  today,
} from "@reeve/contract/rules";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import {
  budgetedRows,
  categoryRows,
  filterCategoriesByConditions,
  firstDayOfWeek,
  groupRows,
} from "./context.ts";
import type { CategoryRow } from "./context.ts";
import { intervalKey, intervalRange, keyStart, liveRange, quarterOf } from "./dates.ts";
import type { DateSpan } from "./dates.ts";
import { allOf, readLines, reportFilters, sqlOf, transactionBounds } from "./lines.ts";
import { extractTags } from "./tags.ts";
import { defined } from "../defined.ts";

export type Definition = Omit<CustomReport, "id" | "name">;

export const DEFAULT_DEFINITION = () =>
  ({
    startDate: `${addMonths(monthOf(today()), -5)}-01`,
    endDate: today(),
    isDateStatic: false,
    dateRange: "Last 6 months",
    includeCurrentInterval: true,
    mode: "total",
    groupBy: "Category",
    interval: "Monthly",
    balanceType: "Payment",
    sortBy: "desc",
    showEmpty: false,
    showOffBudget: false,
    showHiddenCategories: true,
    showUncategorized: true,
    trimIntervals: false,
    showTrendLines: false,
    graphType: "BarGraph",
    conditions: [],
    conditionsOp: "and",
  }) satisfies Definition;

type BalanceKey = "totalAssets" | "totalDebts" | "totalTotals" | "netAssets" | "netDebts";

const BALANCE: Record<Definition["balanceType"], BalanceKey> = {
  Payment: "totalDebts",
  Deposit: "totalAssets",
  Net: "totalTotals",
  "Net Payment": "netDebts",
  "Net Deposit": "netAssets",
  Budgeted: "totalTotals",
};

type Uncategorized = "other" | "transfer" | "off_budget" | "all";

interface Row {
  date: string;
  category: string | null;
  categoryHidden: boolean;
  categoryGroup: string | null;
  categoryGroupHidden: boolean;
  account: string;
  accountOffBudget: boolean;
  payee: string | null;
  transferAccount: string | null;
  notes: string | null;
  tagBucket?: string;
  amount: number;
}

interface Item {
  readonly id: string;
  readonly name: string;
  readonly uncategorized?: Uncategorized;
  readonly tagNames?: readonly string[];
  readonly categories?: readonly Item[];
}

type Label = "category" | "categoryGroup" | "payee" | "account" | "tagBucket";

const UNCATEGORIZED: Item = { id: "", name: "Uncategorized", uncategorized: "other" };

const TRANSFERS: Item = { id: "", name: "Transfers", uncategorized: "transfer" };

const OFF_BUDGET: Item = { id: "", name: "Off budget", uncategorized: "off_budget" };

const visible = (rows: readonly Row[], definition: Definition) =>
  rows.filter(
    (row) =>
      (definition.showHiddenCategories || (!row.categoryHidden && !row.categoryGroupHidden)) &&
      (definition.showOffBudget || !row.accountOffBudget) &&
      (definition.showUncategorized || row.category !== null || row.accountOffBudget),
  );

const IN_BUCKET: Record<Uncategorized, (row: Row) => boolean> = {
  off_budget: (row) => row.accountOffBudget,
  transfer: (row) => row.transferAccount !== null && !row.accountOffBudget,
  other: (row) => row.transferAccount === null && !row.accountOffBudget,
  all: () => true,
};

const rowsOf = (item: Item, rows: readonly Row[], label: Label, byCategory: boolean): Row[] =>
  rows.filter((row) => {
    if (byCategory) {
      const categorized = row.category !== null && !row.accountOffBudget;

      if (item.uncategorized !== undefined) {
        return !categorized && IN_BUCKET[item.uncategorized](row);
      }

      if (!categorized) {
        return false;
      }
    }

    return row[label] === (item.id === "" ? null : item.id);
  });

interface Totals {
  totalAssets: number;
  totalDebts: number;
  netAssets: number;
  netDebts: number;
  totalTotals: number;
}

type Group = CustomReportResult["groups"][number];

type GroupInterval = Group["intervals"][number];

const net = (total: number) => ({
  netAssets: Math.max(total, 0),
  netDebts: Math.min(total, 0),
});

const recalculate = (
  item: Item,
  rows: readonly Row[],
  label: Label,
  byCategory: boolean,
  intervals: readonly string[],
  bounds: (index: number) => { intervalStartDate: string; intervalEndDate: string },
): Group => {
  const mine = rowsOf(item, rows, label, byCategory);
  const assets = new Map<string, number>();
  const debts = new Map<string, number>();

  for (const row of mine) {
    const target = row.amount > 0 ? assets : debts;
    target.set(row.date, (target.get(row.date) ?? 0) + row.amount);
  }

  let totalAssets = 0;
  let totalDebts = 0;
  let last: GroupInterval | null = null;

  const perInterval = intervals.map((date, index): GroupInterval => {
    const intervalAssets = assets.get(date) ?? 0;
    const intervalDebts = debts.get(date) ?? 0;
    totalAssets += intervalAssets;
    totalDebts += intervalDebts;
    const total = intervalAssets + intervalDebts;

    const entry = {
      date,
      totalAssets: intervalAssets,
      totalDebts: intervalDebts,
      ...net(total),
      totalTotals: total,
      change: last === null ? 0 : total - last.totalTotals,
      ...bounds(index),
    };

    last = entry;

    return entry;
  });

  const totalTotals = totalAssets + totalDebts;

  const group = {
    id: item.id,
    name: item.name,
    uncategorizedId: item.uncategorized ?? null,
    totalAssets,
    totalDebts,
    ...net(totalTotals),
    totalTotals,
    intervals: perInterval,
  };

  return item.tagNames === undefined ? group : { ...group, tagNames: [...item.tagNames] };
};

const shows = (group: Totals, definition: Definition) => {
  if (definition.showEmpty) {
    return true;
  }

  const key = BALANCE[definition.balanceType];

  return key === "totalTotals"
    ? group.totalDebts !== 0 || group.totalAssets !== 0 || group.totalTotals !== 0
    : group[key] !== 0;
};

const flipped = (sort: Definition["sortBy"]): Definition["sortBy"] => {
  if (sort === "asc") {
    return "desc";
  }

  return sort === "desc" ? "asc" : sort;
};

const comparator = (definition: Definition) => {
  const key = BALANCE[definition.balanceType];
  const { sortBy } = definition;
  const sort = key === "totalDebts" || key === "netDebts" ? flipped(sortBy) : sortBy;

  return (a: Group, b: Group) => {
    if (sort === "asc") {
      return a[key] - b[key];
    }

    if (sort === "desc") {
      return b[key] - a[key];
    }

    if (sort === "name") {
      return a.name.localeCompare(b.name);
    }

    return 0;
  };
};

interface Trim {
  readonly start: number;
  readonly end: number;
}

const intervalBounds = (
  series: readonly (readonly Totals[])[],
  length: number,
  definition: Definition,
): Trim => {
  if (!definition.trimIntervals || length === 0) {
    return { start: 0, end: length - 1 };
  }

  const key = BALANCE[definition.balanceType];
  let start = length;
  let end = -1;

  for (const intervals of series) {
    const first = intervals.findIndex((interval) => interval[key] !== 0);

    if (first === -1) {
      continue;
    }

    start = Math.min(start, first);
    let last = intervals.length - 1;

    while (last >= 0 && defined(intervals[last])[key] === 0) {
      last -= 1;
    }

    end = Math.max(end, last);
  }

  return start === length || end === -1 ? { start: 0, end: -1 } : { start, end };
};

const Named = rowReader(Schema.Struct({ id: Schema.String, name: Schema.String }));

const TagRowSchema = Schema.Struct({ id: Schema.String, tag: Schema.String });

type TagRow = typeof TagRowSchema.Type;

const Tags = rowReader(TagRowSchema);

const DayLine = rowReader(
  Schema.Struct({
    date: Schema.Finite,
    category_id: Schema.NullOr(Schema.String),
    category_hidden: Schema.Finite,
    group_id: Schema.NullOr(Schema.String),
    group_hidden: Schema.Finite,
    account_id: Schema.String,
    on_budget: Schema.Finite,
    payee_id: Schema.NullOr(Schema.String),
    transfer_account: Schema.NullOr(Schema.String),
    notes: Schema.NullOr(Schema.String),
    assets: Schema.Finite,
    debts: Schema.Finite,
  }),
);

const tagCollator = new Intl.Collator("en", { numeric: true, sensitivity: "variant" });

const bucketOf = (matching: readonly TagRow[]): Item => {
  if (matching.length === 0) {
    return { id: "tag-group:untagged", name: "Untagged", tagNames: [] };
  }

  const sorted = [...matching].toSorted(
    (a, b) => tagCollator.compare(a.tag, b.tag) || a.id.localeCompare(b.id),
  );

  return {
    id: `tag-group:${sorted.map((tag) => tag.id).join(":")}`,
    name: sorted.map((tag) => `#${tag.tag}`).join(" + "),
    tagNames: sorted.map((tag) => tag.tag),
  };
};

const bucketByTags = (rows: Row[], tags: readonly TagRow[], showEmpty: boolean): Item[] => {
  const byName = new Map(tags.map((tag) => [tag.tag, tag]));
  const buckets = new Map<string, Item>();

  if (showEmpty) {
    for (const tag of tags) {
      buckets.set(bucketOf([tag]).id, bucketOf([tag]));
    }

    buckets.set("tag-group:untagged", bucketOf([]));
  }

  for (const row of rows) {
    const bucket = bucketOf(
      extractTags(row.notes ?? "").flatMap((name) => {
        const tag = byName.get(name);

        return tag === undefined ? [] : [tag];
      }),
    );

    buckets.set(bucket.id, bucket);
    row.tagBucket = bucket.id;
  }

  return [...buckets.values()];
};

export const reportRange = (book: Book, definition: Definition) => {
  if (definition.isDateStatic) {
    return { start: definition.startDate, end: definition.endDate };
  }

  const bounds = transactionBounds(book);
  const earliest = bounds.earliest === null ? today() : intToDay(bounds.earliest);
  const latest = bounds.latest === null ? today() : intToDay(bounds.latest);

  return liveRange(
    definition.dateRange,
    earliest,
    latest,
    definition.includeCurrentInterval,
    firstDayOfWeek(book),
  );
};

const budgetKey = (month: string, interval: Definition["interval"]): string => {
  if (interval === "Yearly") {
    return month.slice(0, 4);
  }

  return interval === "Quarterly" ? quarterOf(month) : month;
};

const budgetedReportRows = (
  book: Book,
  definition: Definition,
  { start, end }: DateSpan,
  categories: readonly CategoryRow[],
): Row[] => {
  const kept = filterCategoriesByConditions(
    categories,
    definition.conditions,
    definition.conditionsOp,
  ).filter((category) => category.is_income === 0);

  const byId = new Map(kept.map((category) => [category.id, category]));

  return budgetedRows(book, monthToInt(monthOf(start)), monthToInt(monthOf(end))).flatMap((row) => {
    const category = byId.get(row.category_id);

    if (category === undefined) {
      return [];
    }

    const month = `${String(row.month).slice(0, 4)}-${String(row.month).slice(4)}`;

    return [
      {
        date: budgetKey(month, definition.interval),
        category: category.id,
        categoryHidden: category.hidden === 1,
        categoryGroup: category.group_id,
        categoryGroupHidden: category.group_hidden === 1,
        account: "",
        accountOffBudget: false,
        payee: null,
        transferAccount: null,
        notes: null,
        amount: row.amount,
      },
    ];
  });
};

const dayBounds = (interval: Definition["interval"], { start, end }: DateSpan) => {
  if (interval === "Yearly") {
    return [`${start.slice(0, 4)}0000`, `${end.slice(0, 4)}9999`];
  }

  if (interval === "Monthly" || interval === "Quarterly") {
    return [`${monthOf(start).replace("-", "")}00`, `${monthOf(end).replace("-", "")}99`];
  }

  return [String(dayToInt(start)), String(dayToInt(end))];
};

const transactionReportRows = (
  book: Book,
  definition: Definition,
  span: DateSpan,
  scope: AccountScope,
): Row[] => {
  const { interval } = definition;
  const weekStart = firstDayOfWeek(book);

  const lines = readLines(
    book,
    DayLine,
    `l.date, l.category_id, l.category_hidden, l.group_id, l.group_hidden, l.account_id,
       l.on_budget, l.payee_id, l.transfer_account, l.notes,
       sum(CASE WHEN l.amount > 0 THEN l.amount ELSE 0 END) AS assets,
       sum(CASE WHEN l.amount < 0 THEN l.amount ELSE 0 END) AS debts`,
    allOf(
      sqlOf("l.date >= ? AND l.date <= ?", ...dayBounds(interval, span).map(Number)),
      reportFilters(book, { ...definition, scope }),
    ),
    `GROUP BY l.date, l.account_id, l.payee_id, l.category_id, l.transfer_account${
      definition.groupBy === "Tag" ? ", l.notes" : ""
    }`,
  );

  return lines.flatMap((line) => {
    const base = {
      date: intervalKey(intToDay(line.date), interval, weekStart),
      category: line.category_id,
      categoryHidden: line.category_hidden === 1,
      categoryGroup: line.group_id,
      categoryGroupHidden: line.group_hidden === 1,
      account: line.account_id,
      accountOffBudget: line.on_budget === 0,
      payee: line.transfer_account === null ? line.payee_id : `transfer:${line.transfer_account}`,
      transferAccount: line.transfer_account,
      notes: line.notes,
    };

    return [
      ...(line.assets === 0 ? [] : [{ ...base, amount: line.assets }]),
      ...(line.debts === 0 ? [] : [{ ...base, amount: line.debts }]),
    ];
  });
};

const itemOf = ({ id, name }: CategoryRow): Item => ({ id, name });

const categoryItems = (categories: readonly CategoryRow[]): Item[] => [
  ...categories.map(itemOf),
  UNCATEGORIZED,
  OFF_BUDGET,
  TRANSFERS,
];

const groupItems = (book: Book, categories: readonly CategoryRow[]): Item[] => {
  const byGroup = Map.groupBy(categories, (category) => category.group_id);

  return [
    ...groupRows(book).map((group) => ({
      id: group.id,
      name: group.name,
      categories: (byGroup.get(group.id) ?? []).map(itemOf),
    })),
    {
      id: "uncategorized",
      name: "Uncategorized & Off budget",
      uncategorized: "all",
      categories: [UNCATEGORIZED, TRANSFERS, OFF_BUDGET],
    },
  ];
};

const accountItems = (book: Book) =>
  Named.all(
    book.client.prepare(
      "SELECT id, name FROM accounts WHERE type IN ('asset', 'liability') ORDER BY sort_order, name",
    ),
  );

const payeeItems = (book: Book): Item[] => [
  ...Named.all(book.client.prepare("SELECT id, name FROM payees ORDER BY name COLLATE NOCASE")),
  ...accountItems(book).map((account) => ({ id: `transfer:${account.id}`, name: account.name })),
];

const scopedTags = (book: Book, scope: Definition["tagScope"]): readonly TagRow[] => {
  const tags = Tags.all(book.client.prepare("SELECT id, tag FROM tags"));

  return scope === undefined || scope.mode === "all" || scope.tagIds.length === 0
    ? tags
    : scope.tagIds.flatMap((id) => tags.filter((tag) => tag.id === id));
};

interface Grouping {
  readonly label: Label;
  readonly items: readonly Item[];
}

const groupingOf = (
  book: Book,
  definition: Definition,
  shown: Row[],
  categories: readonly CategoryRow[],
  groups: readonly Item[],
): Grouping =>
  Match.value(definition.groupBy).pipe(
    Match.withReturnType<Grouping>(),
    Match.whenOr("Category", "Interval", () => ({
      label: "category",
      items: categoryItems(categories),
    })),
    Match.whenOr("Group", "CategoryGroup", () => ({ label: "categoryGroup", items: groups })),
    Match.when("Payee", () => ({ label: "payee", items: payeeItems(book) })),
    Match.when("Account", () => ({ label: "account", items: accountItems(book) })),
    Match.when("Tag", () => ({
      label: "tagBucket",
      items: bucketByTags(shown, scopedTags(book, definition.tagScope), definition.showEmpty),
    })),
    Match.exhaustive,
  );

const stackedAmount = (key: BalanceKey, entry: Totals): number =>
  Match.value(key).pipe(
    Match.when("totalAssets", () => entry.totalAssets),
    Match.when("totalDebts", () => Math.abs(entry.totalDebts)),
    Match.when("netAssets", () => Math.max(entry.totalTotals, 0)),
    Match.when("netDebts", () => Math.abs(Math.min(entry.totalTotals, 0))),
    Match.when("totalTotals", () => entry.totalTotals),
    Match.exhaustive,
  );

export const runCustomReport = (
  book: Book,
  definition: Definition,
  scope: AccountScope = ALL_ACCOUNTS,
): CustomReportResult => {
  if (definition.groupBy === "Tag" && definition.balanceType === "Budgeted") {
    return invalid("Budgeted reports cannot be split by tags.");
  }

  if (definition.balanceType === "Budgeted" && scope.mode !== "all") {
    return invalid("A budgeted report is budget-wide and cannot follow an account scope.");
  }

  const span = reportRange(book, definition);
  const { start, end } = span;
  const { interval } = definition;
  const weekStart = firstDayOfWeek(book);
  const categories = categoryRows(book);
  const groupList = groupItems(book, categories);

  const rows =
    definition.balanceType === "Budgeted"
      ? budgetedReportRows(book, definition, span, categories)
      : transactionReportRows(book, definition, span, scope);

  const shown = visible(rows, definition);
  const { items, label } = groupingOf(book, definition, shown, categories, groupList);
  const intervals = intervalRange(start, end, interval, weekStart);

  const bounds = (index: number) => ({
    intervalStartDate: index === 0 ? start : keyStart(defined(intervals[index])),
    intervalEndDate:
      index + 1 === intervals.length ? end : addDays(keyStart(defined(intervals[index + 1])), -1),
  });

  const byCategory = label === "category" || label === "categoryGroup";
  const key = BALANCE[definition.balanceType];

  const calculated = items.map((item) =>
    recalculate(item, shown, label, byCategory, intervals, bounds),
  );

  const intervalData = intervals.map((date, index) => {
    let totalAssets = 0;
    let totalDebts = 0;
    let totalTotals = 0;
    const stacked: Record<string, number> = {};

    for (const [i, group] of calculated.entries()) {
      const entry = defined(group.intervals[index]);
      totalAssets += entry.totalAssets;
      totalDebts += entry.totalDebts;
      totalTotals += entry.totalTotals;

      const amount = stackedAmount(key, entry);
      stacked[defined(items[i]).id || defined(items[i]).name] = amount;
    }

    return {
      date,
      totalAssets,
      totalDebts,
      ...net(totalTotals),
      totalTotals,
      ...bounds(index),
      stacked,
    };
  });

  const filtered = calculated.filter((group) => shows(group, definition));

  const range = intervalBounds(
    [...filtered.map((group) => group.intervals), intervalData],
    intervalData.length,
    definition,
  );

  const trim = <T>(list: readonly T[]): T[] =>
    definition.trimIntervals ? list.slice(range.start, range.end + 1) : [...list];

  const sort = comparator(definition);

  const shownGroups = (list: readonly Item[], level: Label) =>
    list.flatMap((item) => {
      const group = recalculate(item, shown, level, true, intervals, bounds);

      return shows(group, definition) ? [{ item, group }] : [];
    });

  const groupedData: Group[] = byCategory
    ? shownGroups(groupList, "categoryGroup").map(({ item, group }) => ({
        ...group,
        categories: shownGroups(item.categories ?? [], "category").map((each) => each.group),
      }))
    : [];

  const groupedRange = intervalBounds(
    groupedData.flatMap((group) => [
      group.intervals,
      ...(group.categories ?? []).map((category) => category.intervals),
    ]),
    groupedData[0]?.intervals.length ?? 0,
    definition,
  );

  const trimGrouped = <T>(list: readonly T[]): T[] =>
    definition.trimIntervals ? list.slice(groupedRange.start, groupedRange.end + 1) : [...list];

  const totalAssets = intervalData.reduce((sum, each) => sum + each.totalAssets, 0);
  const totalDebts = intervalData.reduce((sum, each) => sum + each.totalDebts, 0);

  return {
    start,
    end,
    groups: filtered
      .map((group) => ({ ...group, intervals: trim(group.intervals) }))
      .toSorted(sort),
    intervals: trim(intervalData),
    groupedData: groupedData
      .map((group) => ({
        ...group,
        intervals: trimGrouped(group.intervals),
        categories: (group.categories ?? [])
          .map((category) => ({ ...category, intervals: trimGrouped(category.intervals) }))
          .toSorted(sort),
      }))
      .toSorted(sort),
    totalAssets,
    totalDebts,
    netAssets: intervalData.reduce((sum, each) => sum + each.netAssets, 0),
    netDebts: intervalData.reduce((sum, each) => sum + each.netDebts, 0),
    totalTotals: totalAssets + totalDebts,
  };
};
