import { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";

export const SpendingFigureSchema = Schema.Struct({
  category: Schema.Struct({ id: Schema.String, name: Schema.String }),
  month: Schema.String,
});

export type SpendingFigure = typeof SpendingFigureSchema.Type;

export const SpendingRequestSchema = UiSchema.TaggedEnum({
  Listing: { figure: SpendingFigureSchema },
  Showing: { figure: SpendingFigureSchema, row: RegisterRow },
});

export type SpendingRequest = typeof SpendingRequestSchema.Type;

export const spendingPane = definePane(SpendingRequestSchema);

export const ForecastRequestSchema = UiSchema.TaggedEnum({
  EditingSchedule: { schedule: Schema.String },
});

export const forecastPane = definePane(ForecastRequestSchema);
