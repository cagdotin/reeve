import type { CustomReportResult } from "@reeve/contract/catalog";
import type { BalanceType, GroupBy, ReportMode } from "./custom.ts";
import { intervalLabel } from "./labels.ts";

type Figures = Pick<
  CustomReportResult["intervals"][number],
  "totalAssets" | "totalDebts" | "netAssets" | "netDebts" | "totalTotals"
>;

export interface CustomRow {
  readonly key: string;
  readonly name: string;
  readonly nested: boolean;
  readonly totals: Figures;
  readonly intervals: readonly Figures[];
}

export const signedAmount = (figures: Figures, balanceType: BalanceType): number =>
  ({
    Payment: figures.totalDebts,
    Deposit: figures.totalAssets,
    "Net Payment": -Math.abs(figures.netDebts),
    "Net Deposit": figures.netAssets,
    Net: figures.totalTotals,
    Budgeted: figures.totalTotals,
  })[balanceType];

type Group = CustomReportResult["groups"][number];

const rowOf = (group: Omit<Group, "categories">, prefix: string, nested: boolean): CustomRow => ({
  key: `${prefix}:${group.id === "" ? group.name : group.id}`,
  name: group.name,
  nested,
  totals: group,
  intervals: group.intervals,
});

export const customRows = (
  { groupedData, groups, intervals }: CustomReportResult,
  groupBy: GroupBy,
): readonly CustomRow[] => {
  if (groupBy === "Interval") {
    return intervals.map((interval) => ({
      key: interval.date,
      name: intervalLabel(interval.date),
      nested: true,
      totals: interval,
      intervals: [],
    }));
  }

  return groupBy === "Category"
    ? groupedData.flatMap((group) => [
        rowOf(group, "group", false),
        ...(group.categories ?? []).map((category) => rowOf(category, "category", true)),
      ])
    : groups.map((group) => rowOf(group, "group", true));
};

export const totalsRow = (report: CustomReportResult, groupBy: GroupBy): CustomRow => ({
  key: "totals",
  name: "Totals",
  nested: groupBy !== "Category",
  totals: report,
  intervals: report.intervals,
});

export const nameHeading = (groupBy: GroupBy): string =>
  groupBy === "CategoryGroup" ? "Category" : groupBy;

export interface ShownColumns {
  readonly intervals: readonly { readonly date: string; readonly at: number }[];
  readonly split: boolean;
}

export const shownColumns = (
  { intervals }: CustomReportResult,
  options: {
    readonly mode: ReportMode;
    readonly groupBy: GroupBy;
    readonly balanceType: BalanceType;
  },
): ShownColumns => {
  const { balanceType, groupBy, mode } = options;
  const overTime = mode === "time" && groupBy !== "Interval";
  const shown = overTime ? intervals.map(({ date }, at) => ({ date, at })) : [];

  return { intervals: shown, split: balanceType === "Net" && shown.length === 0 };
};
