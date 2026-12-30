import type { Book } from "@reeve/contract";
import { lineAmount } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { moneyOf, parseMoney } from "#books/format";
import { parsePrice, parseQuantity } from "./measures.ts";

export const NewLineSchema = Schema.Struct({
  text: Schema.String,
  quantity: Schema.String,
  price: Schema.String,
  total: Schema.String,
});

export type NewLine = typeof NewLineSchema.Type;

export const EMPTY_LINE: NewLine = { text: "", quantity: "1", price: "", total: "" };

export const readLine = (book: Book, typed: NewLine) => {
  const text = typed.text.trim();
  const quantity = parseQuantity(typed.quantity) ?? 1;
  const unitPrice = parsePrice(typed.price, moneyOf(book));
  const lineTotal = typed.total.trim() === "" ? null : parseMoney(book, typed.total);
  const computed = unitPrice === null ? null : lineAmount(quantity, unitPrice);

  return {
    computed,
    line:
      text === "" || (lineTotal === null && computed === null)
        ? null
        : {
            text,
            quantity,
            ...(unitPrice !== null && { unitPrice }),
            ...(lineTotal !== null && { lineTotal }),
          },
  };
};
