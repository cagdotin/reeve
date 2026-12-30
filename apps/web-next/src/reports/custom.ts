import type { CustomReport, CustomReportResult } from "@reeve/contract/catalog";
import { foldSeries } from "@reeve/ui-next/charts/fold";
import type { FoldedSeries } from "@reeve/ui-next/charts/fold";
import { intervalLabel } from "./labels.ts";

export type ReportMode = CustomReport["mode"];

export type BalanceType = CustomReport["balanceType"];

export type GroupBy = CustomReport["groupBy"];

export type GraphType =
  | "TableGraph"
  | "BarGraph"
  | "AreaGraph"
  | "DonutGraph"
  | "LineGraph"
  | "StackedBarGraph";

type Totals = Pick<
  CustomReportResult["intervals"][number],
  "totalAssets" | "totalDebts" | "netAssets" | "netDebts" | "totalTotals"
>;

export const amountOf = (totals: Totals, balanceType: BalanceType): number =>
  ({
    Payment: Math.abs(totals.totalDebts),
    Deposit: totals.totalAssets,
    "Net Payment": Math.abs(totals.netDebts),
    "Net Deposit": totals.netAssets,
    Net: totals.totalTotals,
    Budgeted: totals.totalTotals,
  })[balanceType];

export const isMoneyOut = (balanceType: BalanceType) =>
  balanceType === "Payment" || balanceType === "Net Payment";

export interface TotalRow {
  readonly key: string;
  readonly name: string;
  readonly value: number;
}

const keyOf = ({ id, name }: { readonly id: string; readonly name: string }) =>
  id === "" ? name : id;

export const totalRows = (
  { groups, intervals }: CustomReportResult,
  groupBy: GroupBy,
  balanceType: BalanceType,
): readonly TotalRow[] =>
  groupBy === "Interval"
    ? intervals.map((interval) => ({
        key: interval.date,
        name: intervalLabel(interval.date),
        value: amountOf(interval, balanceType),
      }))
    : groups.map((group) => ({
        key: keyOf(group),
        name: group.name,
        value: amountOf(group, balanceType),
      }));

const LARGEST = 6;

export const largestRows = (rows: readonly TotalRow[]): readonly TotalRow[] =>
  rows.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, LARGEST);

export interface TimeSeries extends FoldedSeries {
  readonly values: readonly number[];
}

const summed = (members: readonly string[], valueOf: (member: string) => number | undefined) =>
  members.reduce((sum, member) => sum + (valueOf(member) ?? 0), 0);

export const timeSeries = (
  { groups, intervals }: CustomReportResult,
  balanceType: BalanceType,
): readonly TimeSeries[] =>
  foldSeries(
    groups.map((group) => ({
      id: keyOf(group),
      name: group.name,
      size: Math.abs(amountOf(group, balanceType)),
    })),
  ).map((series) => ({
    ...series,
    values: intervals.map(({ stacked }) => summed(series.members, (member) => stacked[member])),
  }));

export const donutParts = (rows: readonly TotalRow[]): readonly TotalRow[] => {
  const shown = rows.filter(({ value }) => value > 0);
  const amounts = new Map(shown.map(({ key, value }) => [key, value]));

  return foldSeries(shown.map(({ key, name, value }) => ({ id: key, name, size: value }))).map(
    ({ id, members, name }) => ({
      key: id,
      name,
      value: summed(members, (member) => amounts.get(member)),
    }),
  );
};
