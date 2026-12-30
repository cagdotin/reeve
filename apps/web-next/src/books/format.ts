import type { Book } from "@reeve/contract";
import { formatAmount, parseAmount } from "@reeve/contract/rules";
import type { MoneyFormat } from "@reeve/contract/rules";
import { format, parseISO } from "date-fns";

export const moneyOf = ({ settings }: Book): MoneyFormat => ({
  numberFormat: settings.numberFormat,
  hideFraction: settings.hideFraction,
});

export const money = (book: Book, amount: number): string => formatAmount(amount, moneyOf(book));

export const parseMoney = (book: Book, text: string): number | null =>
  parseAmount(text, moneyOf(book));

export const day = (book: Book, date: string): string =>
  format(parseISO(date), book.settings.dateFormat);
