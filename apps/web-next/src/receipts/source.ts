import { Schema } from "effect";

export const ReceiptSourceSchema = Schema.Struct({
  transactionId: Schema.String,
  date: Schema.String,
  payee: Schema.NullOr(Schema.String),
  amount: Schema.Finite,
});

export type ReceiptSource = typeof ReceiptSourceSchema.Type;
