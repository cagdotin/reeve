import { Predicate } from "effect";
import type { FormulaMeta } from "./settings.ts";
import { liveFrame } from "@reeve/contract/report-inputs";

export const FORMULA_FUNCTIONS = [
  'QUERY("name")',
  'QUERY_COUNT("name")',
  'BALANCE_OF("Account")',
  "BUDGET_QUERY(dimension, categories, start, end)",
  "INTEGER_TO_AMOUNT(n)",
  "FIXED(n, digits)",
  "FORMATCURRENCY(n)",
] as const;

const grouped = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export const formulaText = (result: number | string | boolean | null): string => {
  if (result === null) {
    return "—";
  }
  return Predicate.isNumber(result) ? grouped.format(result) : String(result);
};

export type FormulaQueries = NonNullable<FormulaMeta["queries"]>;

export type FormulaQuery = FormulaQueries[string];

export const withNewQuery = (queries: FormulaQueries, typed: string): FormulaQueries | null => {
  const name = typed.trim();
  return name === "" || Object.hasOwn(queries, name)
    ? null
    : {
        ...queries,
        [name]: { conditions: [], conditionsOp: "and", timeFrame: liveFrame() },
      };
};

export const withQuery = (
  queries: FormulaQueries,
  name: string,
  change: FormulaQuery,
): FormulaQueries => ({ ...queries, [name]: { ...queries[name], ...change } });

export const withoutQuery = (queries: FormulaQueries, name: string): FormulaQueries =>
  Object.fromEntries(Object.entries(queries).filter(([each]) => each !== name));
