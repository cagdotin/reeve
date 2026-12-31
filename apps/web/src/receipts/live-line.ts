import type { ReceiptLine } from "@reeve/contract/catalog";
import { lineAmount, lineMismatch } from "@reeve/contract/receipts";
import { Schema } from "effect";

export const LiveLineSchema = Schema.Struct({
  quantity: Schema.optionalKey(Schema.Finite),
  unitPrice: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  lineTotal: Schema.optionalKey(Schema.Finite),
});

export type LiveLine = typeof LiveLineSchema.Type;

type Figures = Pick<ReceiptLine, "quantity" | "unitPrice" | "lineTotal">;

export const typedLine = (line: Figures, live: LiveLine): Figures => {
  const quantity = live.quantity ?? line.quantity;
  const unitPrice = live.unitPrice === undefined ? line.unitPrice : live.unitPrice;
  const retyped = live.quantity !== undefined || live.unitPrice !== undefined;

  const computed = retyped && unitPrice !== null ? lineAmount(quantity, unitPrice) : line.lineTotal;

  return { quantity, unitPrice, lineTotal: live.lineTotal ?? computed };
};

export const mismatchOf = (line: Figures, live: LiveLine) => lineMismatch(typedLine(line, live));

export const movedIds = (ids: readonly string[], id: string, by: -1 | 1): readonly string[] => {
  const index = ids.indexOf(id);
  const others = ids.filter((each) => each !== id);

  return index === -1 ? ids : others.toSpliced(index + by, 0, id);
};
