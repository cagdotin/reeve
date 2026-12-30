import type { MonteCarloReport } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { tenths } from "../labels.ts";

const Amounts = Schema.Array(Schema.Finite);

const RunRowSchema = Schema.Struct({
  year: Schema.Int,
  startBalance: Schema.Finite,
  withdrawal: Schema.Finite,
  plannedSpending: Schema.Finite,
  spent: Schema.Finite,
  growth: Schema.Finite,
  endBalance: Schema.Finite,
  potBalances: Amounts,
  inflation: Schema.NullOr(Schema.Finite),
  income: Schema.Finite,
  incomeAmounts: Amounts,
  incomeTax: Schema.Finite,
  unspentIncome: Schema.Finite,
  surplusSaved: Schema.Finite,
  contributions: Schema.Finite,
  contributionAmounts: Amounts,
  potWithdrawals: Amounts,
  taxPaid: Schema.Finite,
  feesPaid: Schema.Finite,
  afterDepletion: Schema.optionalKey(Schema.Boolean),
});

export type RunRow = typeof RunRowSchema.Type;

const decodeRows = Schema.decodeUnknownOption(Schema.Array(RunRowSchema));

export const runRows = ({ runDetail }: Pick<MonteCarloReport, "runDetail">): readonly RunRow[] =>
  Option.getOrElse(decodeRows(runDetail), () => []);

type RunColumnKey =
  | "start"
  | "income"
  | "contributions"
  | "withdrawal"
  | "tax"
  | "planned"
  | "fees"
  | "growth"
  | "end";

export const runAmount = (row: RunRow, key: RunColumnKey): number =>
  Math.round(
    {
      start: row.startBalance,
      income: row.income,
      contributions: row.contributions + row.surplusSaved,
      withdrawal: row.withdrawal,
      tax: row.taxPaid + row.incomeTax,
      planned: row.plannedSpending,
      fees: row.feesPaid,
      growth: row.growth,
      end: row.endBalance,
    }[key],
  );

export const fundedYears = (rows: readonly RunRow[]) =>
  rows.filter(({ afterDepletion }) => afterDepletion !== true);

export const movedIn = (rows: readonly RunRow[]) => ({
  income: rows.some(({ income }) => income !== 0),
  contributions: rows.some(
    ({ contributions, surplusSaved }) => contributions !== 0 || surplusSaved !== 0,
  ),
  tax: rows.some(({ incomeTax, taxPaid }) => taxPaid !== 0 || incomeTax !== 0),
  fees: rows.some(({ feesPaid }) => feesPaid !== 0),
});

export const fellShort = ({ plannedSpending, spent }: RunRow) => spent < plannedSpending - 1;

export const inflationText = ({ inflation }: RunRow) =>
  inflation === null ? "-" : `${tenths(inflation * 100)}%`;
