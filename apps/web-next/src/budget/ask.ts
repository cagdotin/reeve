import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { CategoryRequestSchema } from "#categories/request";
import { TargetRequestSchema } from "#targets/request";
import { AmountRequestSchema } from "./amounts.ts";
import { BudgetFigureSchema } from "./figure.ts";
import { BudgetWriteSchema } from "./writes.ts";

export const BudgetAskSchema = UiSchema.TaggedEnum({
  Write: { write: BudgetWriteSchema },
  Amount: { request: AmountRequestSchema },
  Category: { request: CategoryRequestSchema },
  Targets: { request: TargetRequestSchema },
  Records: { figure: BudgetFigureSchema },
  FoldGroup: { group: Schema.String },
  FoldRow: { category: Schema.String },
});

export type BudgetAsk = typeof BudgetAskSchema.Type;

export const BudgetAskEvents = UiSchema.TaggedEnum({ Asked: { ask: BudgetAskSchema } });
