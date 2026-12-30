import { Schema } from "effect";

const GraphTypeSchema = Schema.Literals([
  "TableGraph",
  "BarGraph",
  "StackedBarGraph",
  "LineGraph",
  "AreaGraph",
  "DonutGraph",
]);

const isGraphType = Schema.is(GraphTypeSchema);

export const graphOf = (saved: string | undefined): typeof GraphTypeSchema.Type =>
  isGraphType(saved) ? saved : "BarGraph";
