import { monthOf } from "@reeve/contract/rules";
import { format, parseISO } from "date-fns";

const MONTH = /^\d{4}-\d{2}$/u;

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

export const shortMonth = (month: string) => format(parseISO(month), "MMM yyyy");

export const longMonth = (month: string) => format(parseISO(month), "MMMM yyyy");

export const intervalLabel = (key: string) => {
  if (DAY.test(key)) {
    return format(parseISO(key), "MMM d");
  }

  return MONTH.test(key) ? format(parseISO(key), "MMM yy") : key;
};

export const rangeLabel = (start: string, end: string) => {
  const from = shortMonth(monthOf(start));
  const to = shortMonth(monthOf(end));

  return from === to ? from : `${from} – ${to}`;
};

const compactFormat = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

const WRITTEN_OUT = 10_000;

export const compactMoney = (amount: number) => {
  const units = amount / 100;

  return Math.abs(units) < WRITTEN_OUT
    ? Math.round(units).toLocaleString()
    : compactFormat.format(units);
};

export const tenths = (value: number) => Math.round(value * 10) / 10;

export const hundredths = (value: number) => Math.round(value * 100) / 100;
