import type { Book } from "@reeve/contract";
import type { CalendarReport } from "@reeve/contract/catalog";
import { format, parseISO } from "date-fns";
import type { Html } from "effect/ui/html";
import { CalendarMonth } from "@reeve/ui-next/charts/strips";
import { money } from "#books/format";
import { longMonth, shortMonth } from "../../labels.ts";

export interface MonthGraphOptions<M> {
  readonly book: Book;
  readonly month: CalendarReport["months"][number];
  readonly compact?: boolean;
  readonly onPick?: (day: string) => M;
}

export const MonthGraph = <M>(
  h: Html.H<M>,
  { book, compact = false, month, onPick }: MonthGraphOptions<M>,
) =>
  CalendarMonth(h, {
    title: compact ? shortMonth(month.month) : longMonth(month.month),
    income: money(book, month.totalIncome),
    expense: money(book, month.totalExpense),
    compact,
    ...(onPick !== undefined && { onPick }),
    days: month.days.map((day) => ({
      key: day.date,
      number: String(Number(day.date.slice(8, 10))),
      weekday: format(parseISO(day.date), compact ? "EEEEE" : "EEE"),
      title: `${day.date}: income ${money(book, day.income)}, expenses ${money(book, day.expense)}`,
      inMonth: day.inMonth,
      income: day.incomeSize,
      expense: day.expenseSize,
    })),
  });
