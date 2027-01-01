import { Schema } from "effect";
import { Day, Id } from "../domain.ts";
import { cli } from "../operation.ts";
import { UNITS } from "../receipts.ts";

const ReceiptUnitSchema = Schema.Literals(UNITS).annotate({
  description: "piece, pack, g, kg, ml, l, oz, lb or fl_oz",
});

export type ReceiptUnit = typeof ReceiptUnitSchema.Type;

export { ReceiptUnitSchema as ReceiptUnit };

export const nullable = <S extends Schema.Top>(schema: S, description: string) =>
  Schema.optionalKey(Schema.NullOr(schema)).annotate({ description });

export const optional = <S extends Schema.Top>(schema: S, description: string) =>
  Schema.optionalKey(schema).annotate({ description });

export const optionalList = <S extends Schema.Top>(entry: S, description: string) =>
  Schema.optionalKey(Schema.Array(entry)).annotate({ description, ...cli({ file: true }) });

export const Ids = (description: string) => Schema.Array(Id).annotate({ description });

export const Paging = {
  limit: optional(Schema.Int, "At most this many; 100 by default"),
  offset: optional(Schema.Int, "Skip this many"),
};

export const Range = {
  from: optional(Day, "First day included"),
  to: optional(Day, "Last day included"),
};
