import type { Account, Book, CategoryGroup } from "@reeve/contract";
import { money, parseMoney } from "#books/format";
import { hundredths } from "./labels.ts";

export type NumberKind = "percent" | "money";

export const writtenNumber = (book: Book, kind: NumberKind, value: number | null): string => {
  if (value === null) {
    return "";
  }

  return kind === "money" ? money(book, value) : String(hundredths(value * 100));
};

export const readNumber = (
  book: Book,
  kind: NumberKind,
  text: string,
): number | null | undefined => {
  const trimmed = text.trim();

  if (trimmed === "") {
    return null;
  }

  if (kind === "money") {
    return parseMoney(book, trimmed) ?? undefined;
  }

  const percent = Number(trimmed);

  return Number.isFinite(percent) ? percent / 100 : undefined;
};

export const expenseChoices = (groups: readonly CategoryGroup[]) =>
  groups.flatMap(({ categories, isIncome }) =>
    isIncome ? [] : categories.map(({ id, name }) => ({ value: id, label: name })),
  );

export const openAccountChoices = (accounts: readonly Account[]) =>
  accounts.flatMap(({ closed, id, name }) => (closed ? [] : [{ value: id, label: name }]));
