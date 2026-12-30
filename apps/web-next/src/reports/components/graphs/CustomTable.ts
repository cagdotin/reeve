import type { Book } from "@reeve/contract";
import type { CustomReportResult } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import type { BalanceType, GroupBy, ReportMode } from "../../custom.ts";
import {
  customRows,
  nameHeading,
  signedAmount,
  shownColumns,
  totalsRow,
} from "../../custom-table.ts";
import type { CustomRow } from "../../custom-table.ts";
import { intervalLabel } from "../../labels.ts";
import { Amount, DataTable } from "../report-parts.ts";
import type { Column } from "../report-parts.ts";

export interface CustomTableOptions {
  readonly book: Book;
  readonly report: CustomReportResult;
  readonly mode: ReportMode;
  readonly groupBy: GroupBy;
  readonly balanceType: BalanceType;
}

export const CustomTable = <M>(h: Html.H<M>, options: CustomTableOptions) => {
  const { balanceType, book, groupBy, report } = options;
  const { intervals, split } = shownColumns(report, options);
  const totalOf = ({ totals }: CustomRow) => signedAmount(totals, balanceType);

  const overTime = intervals.map(({ at, date }): Column<M, CustomRow> => ({
    key: date,
    label: intervalLabel(date),
    end: true,
    value: (row) => {
      const figures = row.intervals[at];

      return figures === undefined ? "" : Amount(h, book, signedAmount(figures, balanceType));
    },
  }));

  const both: readonly Column<M, CustomRow>[] = [
    { key: "deposits", label: "Deposits", money: ({ totals }) => totals.totalAssets },
    { key: "payments", label: "Payments", money: ({ totals }) => totals.totalDebts },
  ];

  const average: Column<M, CustomRow> = {
    key: "average",
    label: "Average",
    money: (row) => Math.round(totalOf(row) / intervals.length),
  };

  const columns: readonly Column<M, CustomRow>[] = [
    {
      key: "name",
      label: nameHeading(groupBy),
      value: ({ name, nested }) => h.span.class(nested ? "ps-4" : "font-medium").children(name),
    },
    ...overTime,
    ...(split ? both : []),
    { key: "total", label: "Total", class: "font-medium", money: totalOf },
    ...(intervals.length === 0 ? [] : [average]),
  ];

  return DataTable(h, {
    book,
    columns,
    rows: customRows(report, groupBy),
    rowKey: ({ key }) => key,
    footer: totalsRow(report, groupBy),
  });
};
