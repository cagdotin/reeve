import type { Book } from "@reeve/contract";
import { parseMoney } from "#books/format";

export interface Statement {
  readonly typed: string | null;
  readonly adjust: boolean;
  readonly cleared: number;
}

export interface Reckoning {
  readonly balance: number | null;
  readonly difference: number;
  readonly ready: boolean;
}

export const reckon = (book: Book, { adjust, cleared, typed }: Statement): Reckoning => {
  const balance = typed === null ? cleared : parseMoney(book, typed);
  const difference = balance === null ? 0 : balance - cleared;

  return { balance, difference, ready: balance !== null && (difference === 0 || adjust) };
};
