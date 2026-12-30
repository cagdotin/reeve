import type { Book } from "@reeve/contract";
import { formatAmount, parseAmount } from "@reeve/contract/rules";
import type { MoneyFormat } from "@reeve/contract/rules";
import { format as formatDate, parseISO } from "date-fns";
import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";

export interface BookContext {
  readonly id: string;
  readonly book: Book;
  readonly money: MoneyFormat;
  readonly format: (amount: number) => string;
  readonly parse: (text: string) => number | null;
  readonly formatDay: (day: string) => string;
}

const Context = createContext<BookContext | null>(null);

export const BookProvider = ({ book, children }: { book: Book; children: ReactNode }) => {
  const value = useMemo((): BookContext => {
    const money: MoneyFormat = {
      numberFormat: book.settings.numberFormat,
      hideFraction: book.settings.hideFraction,
    };

    return {
      id: book.id,
      book,
      money,
      format: (amount) => formatAmount(amount, money),
      parse: (text) => parseAmount(text, money),
      formatDay: (day) => formatDate(parseISO(day), book.settings.dateFormat),
    };
  }, [book]);

  return <Context value={value}>{children}</Context>;
};

export const useBook = (): BookContext => {
  const value = useContext(Context);

  if (value === null) {
    throw new Error("useBook outside a BookProvider");
  }

  return value;
};
