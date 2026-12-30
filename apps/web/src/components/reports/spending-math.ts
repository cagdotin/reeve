import type { SpendingReport } from "@reeve/contract/catalog";
import { currentMonth, today } from "@reeve/contract/rules";
import { shortMonth } from "./meta";
import type { SpendingMode } from "./meta";

export const comparisonLabel = (mode: SpendingMode, report: SpendingReport) => {
  if (mode === "budget") {
    return "Budgeted";
  }

  if (mode === "average") {
    return "Average";
  }

  return shortMonth(report.compareTo);
};

export const comparisonDay = (report: SpendingReport) =>
  report.compare === currentMonth() ? Math.min(Number(today().slice(8, 10)), 28) : 28;

export const spendingDifference = (report: SpendingReport, mode: SpendingMode) => {
  const row = spendingRows(report, mode)[comparisonDay(report) - 1];

  return row === undefined ? 0 : (row.compare ?? 0) - (row.other ?? 0);
};

export const spendingRows = (report: SpendingReport, mode: SpendingMode) =>
  report.days.map((day) => ({
    day: day.day,
    compare: day.compare === null ? null : -day.compare,
    other:
      mode === "budget"
        ? -day.budget
        : mode === "average"
          ? -day.average
          : day.compareTo === null
            ? null
            : -day.compareTo,
  }));
