import type { Book } from "@reeve/contract";
import { Option, Schema } from "effect";
import { money, parseMoney } from "#books/format";

export type FieldKind = "money" | "count" | "percent";

const decodeNumber = Schema.decodeUnknownOption(Schema.FiniteFromString);

export const showField = (book: Book, kind: FieldKind, value: number): string =>
  kind === "money" ? money(book, value) : String(value);

export interface FieldRule {
  readonly kind: FieldKind;
  readonly min: number;
}

export const readField = (book: Book, { kind, min }: FieldRule, text: string): number | null => {
  if (kind === "money") {
    const cents = parseMoney(book, text);

    return cents === null || cents < 0 ? null : cents;
  }

  const value = text.trim() === "" ? null : Option.getOrNull(decodeNumber(text.trim()));

  if (value === null || kind === "percent") {
    return value;
  }

  return Number.isInteger(value) && value >= min ? value : null;
};
