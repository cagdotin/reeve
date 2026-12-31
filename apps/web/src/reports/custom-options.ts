import { CustomReport, reportSettings } from "@reeve/contract/catalog";
import type { SavedReport } from "@reeve/contract/catalog";
import {
  addMonths,
  currentMonth,
  firstDay,
  lastDay,
  monthOf,
  monthRange,
  today,
} from "@reeve/contract/rules";
import { Equal, Option, Schema, Struct } from "effect";
import { HeldConditions } from "./conditions.ts";
import type { BalanceType, GraphType, GroupBy, ReportMode } from "./custom.ts";
import type { CustomRouteValue } from "./explore-custom.ts";
import { shortMonth } from "./labels.ts";
import { reportScope } from "./scope.ts";

export const CustomSettings = Schema.Struct({
  ...Struct.omit(CustomReport.fields, ["id", "name"]),
  conditions: HeldConditions,
});

export type CustomMeta = typeof CustomSettings.Type;

export const CustomChange = reportSettings.custom;

export type CustomChangeMeta = typeof CustomChange.Type;

const RECENT_MONTHS = 5;

export const newCustomReport = (): CustomMeta => ({
  startDate: firstDay(addMonths(currentMonth(), -RECENT_MONTHS)),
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
  showHiddenCategories: false,
  showUncategorized: false,
  trimIntervals: false,
  showTrendLines: false,
  graphType: "BarGraph",
  conditions: [],
  conditionsOp: "and",
});

const UNSAID_IN_A_SAVED_REPORT = { showHiddenCategories: true, showUncategorized: true };

const baseOf = (saved: SavedReport | null): CustomMeta =>
  saved?.definition.type === "custom"
    ? { ...newCustomReport(), ...UNSAID_IN_A_SAVED_REPORT, ...saved.definition.settings }
    : newCustomReport();

const decodeSettings = Schema.decodeUnknownOption(CustomSettings);

export const customExploration = (route: CustomRouteValue, saved: SavedReport | null) => {
  const base = baseOf(saved);
  const settings = Option.getOrElse(decodeSettings(route.search.explore), () => base);

  return {
    ...reportScope(route.search.scope, saved?.definition.scope.accounts),
    base,
    settings,
    dirty: saved !== null && !Equal.equals(settings, base),
  };
};

export const GRAPHS: Readonly<Record<ReportMode, readonly GraphType[]>> = {
  total: ["TableGraph", "BarGraph", "AreaGraph", "DonutGraph"],
  time: ["TableGraph", "StackedBarGraph", "LineGraph"],
};

export const GRAPH_LABELS: Readonly<Record<GraphType, string>> = {
  TableGraph: "Table",
  BarGraph: "Bar",
  AreaGraph: "Area",
  DonutGraph: "Donut",
  LineGraph: "Line",
  StackedBarGraph: "Stacked bar",
};

type Drawn = Pick<CustomMeta, "graphType" | "mode">;

export const graphOf = ({ graphType, mode }: Drawn): GraphType =>
  GRAPHS[mode].find((graph) => graph === graphType) ?? "TableGraph";

export const splitAllowed = (mode: ReportMode, graph: GraphType, groupBy: GroupBy): boolean => {
  if (groupBy === "CategoryGroup") {
    return graph === "DonutGraph";
  }

  if (graph === "AreaGraph") {
    return groupBy === "Interval";
  }

  return mode === "total" || groupBy !== "Interval";
};

export const typeAllowed = (
  mode: ReportMode,
  graph: GraphType,
  balanceType: BalanceType,
): boolean => {
  if (graph === "DonutGraph") {
    return balanceType !== "Net";
  }

  return (
    mode === "total" ||
    graph !== "TableGraph" ||
    (balanceType !== "Net Payment" && balanceType !== "Net Deposit")
  );
};

const fitting = (settings: CustomMeta, mode: ReportMode, graph: GraphType): CustomChangeMeta => {
  const { balanceType, groupBy } = settings;
  const fallback = graph === "AreaGraph" ? "Interval" : "Category";

  return {
    mode,
    graphType: graph,
    groupBy: splitAllowed(mode, graph, groupBy) ? groupBy : fallback,
    balanceType: typeAllowed(mode, graph, balanceType) ? balanceType : "Payment",
  };
};

export const withGraph = (settings: CustomMeta, graph: GraphType): CustomChangeMeta =>
  fitting(settings, settings.mode, graph);

const FIRST_GRAPH = { total: "BarGraph", time: "StackedBarGraph" } as const;

export const withMode = (settings: CustomMeta, mode: ReportMode): CustomChangeMeta =>
  fitting(settings, mode, graphOf(settings) === "TableGraph" ? "TableGraph" : FIRST_GRAPH[mode]);

interface Choice<V extends string> {
  readonly value: V;
  readonly label: string;
}

export const MODES: readonly Choice<ReportMode>[] = [
  { value: "total", label: "Total" },
  { value: "time", label: "Time" },
];

const SPLITS: readonly Choice<GroupBy>[] = [
  { value: "Category", label: "Category" },
  { value: "Group", label: "Group" },
  { value: "CategoryGroup", label: "Category + group" },
  { value: "Payee", label: "Payee" },
  { value: "Account", label: "Account" },
  { value: "Tag", label: "Tag" },
  { value: "Interval", label: "Interval" },
];

export const splitsFor = (settings: CustomMeta) =>
  SPLITS.filter(({ value }) => splitAllowed(settings.mode, graphOf(settings), value));

const TYPES: readonly Choice<BalanceType>[] = [
  { value: "Payment", label: "Payment" },
  { value: "Deposit", label: "Deposit" },
  { value: "Net", label: "Net" },
  { value: "Net Payment", label: "Net payment" },
  { value: "Net Deposit", label: "Net deposit" },
  { value: "Budgeted", label: "Budgeted" },
];

export const typesFor = (settings: CustomMeta) =>
  TYPES.filter(({ value }) => typeAllowed(settings.mode, graphOf(settings), value));

export const INTERVALS: readonly Choice<CustomMeta["interval"]>[] = [
  { value: "Daily", label: "Daily" },
  { value: "Weekly", label: "Weekly" },
  { value: "Monthly", label: "Monthly" },
  { value: "Quarterly", label: "Quarterly" },
  { value: "Yearly", label: "Yearly" },
];

export const INTERVAL_NOUNS: Readonly<Record<CustomMeta["interval"], string>> = {
  Daily: "day",
  Weekly: "week",
  Monthly: "month",
  Quarterly: "quarter",
  Yearly: "year",
};

export const SORTS: readonly Choice<CustomMeta["sortBy"]>[] = [
  { value: "desc", label: "Descending" },
  { value: "asc", label: "Ascending" },
  { value: "name", label: "Name" },
  { value: "budget", label: "Budget" },
];

const RANGE_NAMES: readonly CustomMeta["dateRange"][] = [
  "This week",
  "Last week",
  "This month",
  "Last month",
  "Current quarter",
  "Previous quarter",
  "Last 30 days",
  "Last 3 months",
  "Last 6 months",
  "Last 12 months",
  "Year to date",
  "Last year",
  "Prior year to date",
  "All time",
];

export const RANGES: readonly Choice<CustomMeta["dateRange"]>[] = RANGE_NAMES.map((value) => ({
  value,
  label: value,
}));

const MONTHS_BACK = 60;

export const staticMonths = ({ endDate, startDate }: CustomMeta) => {
  const now = currentMonth();
  const recent = monthRange(addMonths(now, -MONTHS_BACK), now);

  return [...new Set([...recent, monthOf(startDate), monthOf(endDate)])]
    .toSorted((a, b) => b.localeCompare(a))
    .map((month) => ({ value: month, label: shortMonth(month) }));
};

export const fromMonth = (month: string): CustomChangeMeta => ({ startDate: firstDay(month) });

export const toMonth = (month: string): CustomChangeMeta => ({ endDate: lastDay(month) });
