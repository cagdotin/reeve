import type { BudgetAnalysisReport } from "@reeve/contract/catalog";

const HEADER = "Month,Budgeted,Spent,Overspending Adjustment,Balance";

const written = (amount: number) => (amount / 100).toFixed(2);

export const budgetCsv = ({ intervals }: Pick<BudgetAnalysisReport, "intervals">): string =>
  [
    HEADER,
    ...intervals.map((row) =>
      [
        row.date,
        written(row.budgeted),
        written(row.spent),
        written(row.overspendingAdjustment),
        written(row.balance),
      ].join(","),
    ),
  ].join("\n");

export const csvFileName = (name: string): string => `${name.replaceAll(/[^\w -]/gu, "")}.csv`;
