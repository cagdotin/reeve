import { Schema } from "effect";

export const BUDGET_ACTIONS = [
  { value: "copy-last", label: "Copy last month's budget" },
  { value: "set-zero", label: "Set budgets to zero" },
  { value: "average-3", label: "Set to 3 month average" },
  { value: "average-6", label: "Set to 6 month average" },
  { value: "average-12", label: "Set to yearly average" },
  { value: "set-to-spent", label: "Set budgets to what was spent" },
  { value: "copy-until-year-end", label: "Copy to the rest of the year" },
] as const;

export const BudgetActionSchema = Schema.Literals(BUDGET_ACTIONS.map(({ value }) => value));

export const isBudgetAction = Schema.is(BudgetActionSchema);
