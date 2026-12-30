import { RegisterRow } from "@reeve/contract";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";
import { BudgetFigureSchema } from "./figure.ts";

export const BudgetRequestSchema = UiSchema.TaggedEnum({
  Listing: { figure: BudgetFigureSchema },
  Showing: { figure: BudgetFigureSchema, row: RegisterRow },
});

export type BudgetRequest = typeof BudgetRequestSchema.Type;

export const budgetPane = definePane(BudgetRequestSchema);
