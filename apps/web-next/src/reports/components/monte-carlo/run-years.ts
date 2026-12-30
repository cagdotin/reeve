import type { Book } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import type { Plan } from "../../monte-carlo/plan.ts";
import {
  fellShort,
  fundedYears,
  inflationText,
  movedIn,
  runAmount,
} from "../../monte-carlo/run-detail.ts";
import type { RunRow } from "../../monte-carlo/run-detail.ts";
import { Amount, DataTable } from "../report-parts.ts";
import type { Column, MoneyColumn } from "../report-parts.ts";

const amount = (key: Parameters<typeof runAmount>[1], label: string): MoneyColumn<RunRow> => ({
  key,
  label,
  money: (row) => runAmount(row, key),
});

export const RunYears = <M>(
  h: Html.H<M>,
  options: { readonly book: Book; readonly plan: Plan; readonly rows: readonly RunRow[] },
) => {
  const { book, plan } = options;
  const rows = fundedYears(options.rows);
  const moved = movedIn(rows);

  const columns: readonly Column<M, RunRow>[] = [
    { key: "age", label: "Age", value: ({ year }) => String(plan.currentAge + year - 1) },
    amount("start", "Start balance"),
    ...(moved.income ? [amount("income", "Income")] : []),
    ...(moved.contributions ? [amount("contributions", "Paid in")] : []),
    amount("withdrawal", "Withdrawn"),
    ...(moved.tax ? [amount("tax", "Tax")] : []),
    {
      key: "spent",
      label: "Spent",
      end: true,
      value: (row) =>
        h.span
          .class(fellShort(row) ? "text-destructive-foreground" : "")
          .children(Amount(h, book, Math.round(row.spent))),
    },
    amount("planned", "Planned"),
    ...(moved.fees ? [amount("fees", "Fees")] : []),
    amount("growth", "Growth"),
    { key: "inflation", label: "Inflation", end: true, value: inflationText },
    amount("end", "End balance"),
  ];

  return DataTable(h, { book, columns, rows, rowKey: ({ year }) => String(year) });
};
