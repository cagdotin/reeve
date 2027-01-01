import type { Book } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { parseMoney } from "#books/format";

export const AccountDraftSchema = Schema.Struct({
  name: Schema.String,
  type: Schema.Literals(["asset", "liability"]),
  offBudget: Schema.Boolean,
  balance: Schema.String,
});

export type AccountDraft = typeof AccountDraftSchema.Type;

export const BLANK_ACCOUNT: AccountDraft = {
  name: "",
  type: "asset",
  offBudget: false,
  balance: "",
};

export const newAccount = (book: Book, { balance, name, offBudget, type }: AccountDraft) => {
  const amount = balance.trim() === "" ? 0 : parseMoney(book, balance);
  return name.trim() === "" || amount === null
    ? null
    : { name: name.trim(), type, onBudget: !offBudget, balance: amount, date: today() };
};
