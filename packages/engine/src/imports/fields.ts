import { Predicate } from "effect";
import type { ImportDateFormat, ImportMapping } from "./types.ts";
import * as d from "date-fns";

export const DATE_FORMATS: readonly ImportDateFormat[] = [
  "yyyy mm dd",
  "yy mm dd",
  "mm dd yyyy",
  "mm dd yy",
  "dd mm yyyy",
  "dd mm yy",
];

const MAX_SAFE_NUMBER = 2 ** 51 - 1;

export const looselyParseAmount = (text: string): number | null => {
  const safe = (value: number) =>
    Number.isNaN(value) || Math.abs(value * 100) > MAX_SAFE_NUMBER ? null : value;

  const digits = (value: string) => value.replaceAll(/[^0-9-]/gu, "");
  let amount = text.trim();

  if (amount.startsWith("(") && amount.endsWith(")")) {
    amount = amount.replaceAll("−", "").replace("(", "-").replace(")", "");
  } else {
    amount = amount.replaceAll("−", "-");
  }

  const m = /[.,](?:\d{4,9}|\d{1,2})[^\d.,]*$/u.exec(amount);

  if (m === null || m.index === undefined) {
    return safe(Number.parseFloat(digits(amount)));
  }

  return safe(
    Number.parseFloat(`${digits(amount.slice(0, m.index))}.${digits(amount.slice(m.index + 1))}`),
  );
};

export const amountToInteger = (amount: number): number => Math.round(amount * 100);

export const parseDate = (value: unknown, order: ImportDateFormat): string | null => {
  if (!Predicate.isString(value)) {
    return null;
  }

  const pad = (v: string | undefined) => (v !== undefined && v.length === 1 ? `0${v}` : v);

  const groups = (a: number, b: number) => (text: string) => {
    const parts = text
      .replace(/\bjan(?:\.|uary)?\b/iu, "01")
      .replace(/\bfeb(?:\.|ruary)?\b/iu, "02")
      .replace(/\bmar(?:\.|ch)?\b/iu, "03")
      .replace(/\bapr(?:\.|il)?\b/iu, "04")
      .replace(/\bmay\.?\b/iu, "05")
      .replace(/\bjun(?:\.|e)?\b/iu, "06")
      .replace(/\bjul(?:\.|y)?\b/iu, "07")
      .replace(/\baug(?:\.|ust)?\b/iu, "08")
      .replace(/\bsep(?:\.|t\.?|tember)?\b/iu, "09")
      .replace(/\boct(?:\.|ober)?\b/iu, "10")
      .replace(/\bnov(?:\.|ember)?\b/iu, "11")
      .replace(/\bdec(?:\.|ember)?\b/iu, "12")
      .replace(/^[^\d]+/u, "")
      .replace(/[^\d]+$/u, "")
      .split(/[^\d]+/u);

    if (parts.length >= 3) {
      return parts.slice(0, 3);
    }

    const all = text.replaceAll(/[^\d]/gu, "");

    return [all.slice(0, a), all.slice(a, a + b), all.slice(a + b)];
  };

  const yearFirst = groups(4, 2);
  const twoDigits = groups(2, 2);
  let year: string | undefined;
  let month: string | undefined;
  let day: string | undefined;

  switch (order) {
    case "dd mm yyyy": {
      [day, month, year] = twoDigits(value);
      break;
    }

    case "dd mm yy": {
      const parts = twoDigits(value);
      [day, month, year] = [parts[0], parts[1], `20${parts[2]}`];
      break;
    }

    case "yyyy mm dd": {
      [year, month, day] = yearFirst(value);
      break;
    }

    case "yy mm dd": {
      const parts = twoDigits(value);
      [year, month, day] = [`20${parts[0]}`, parts[1], parts[2]];
      break;
    }

    case "mm dd yy": {
      const parts = twoDigits(value);
      [month, day, year] = [parts[0], parts[1], `20${parts[2]}`];
      break;
    }

    case "mm dd yyyy": {
      [month, day, year] = twoDigits(value);
      break;
    }
  }

  const parsed = `${year}-${pad(month)}-${pad(day)}`;

  return d.isValid(d.parseISO(parsed)) ? parsed : null;
};

export type RawRow = Record<string, unknown>;

export const EMPTY_MAPPING: ImportMapping = {
  date: null,
  payee: null,
  notes: null,
  amount: null,
  inflow: null,
  outflow: null,
  inOut: null,
  category: null,
};

export const applyFieldMappings = (row: RawRow, mapping: ImportMapping): RawRow => {
  const result: RawRow = {};

  for (const [field, target] of Object.entries(mapping)) {
    result[field === "payee" ? "payee_name" : field] = row[target ?? field];
  }

  return result;
};

export const initialMapping = (rows: readonly RawRow[]): ImportMapping => {
  const first = rows[0];

  if (first === undefined) {
    return EMPTY_MAPPING;
  }

  const fields = Object.entries(first);
  const key = (entry: [string, unknown] | undefined) => (entry === undefined ? null : entry[0]);
  const named = (part: string) => fields.find(([name]) => name.toLowerCase().includes(part));

  const date = key(
    named("date") ?? fields.find(([, value]) => /^\d+[-/]\d+[-/]\d+$/u.test(String(value))),
  );

  const amount = key(
    named("amount") ?? fields.find(([, value]) => /^-?[.,\d]+$/u.test(String(value))),
  );

  const category = key(named("category"));

  const payee = key(
    named("payee") ??
      fields.find(([name]) => name !== date && name !== amount && name !== category),
  );

  const notes = key(
    named("notes") ??
      fields.find(
        ([name]) => name !== date && name !== amount && name !== category && name !== payee,
      ),
  );

  const inOut = key(
    fields.find(([name]) => name !== date && name !== amount && name !== payee && name !== notes),
  );

  return { ...EMPTY_MAPPING, date, amount, payee, notes, inOut, category };
};

export const initialDateFormat = (
  rows: readonly RawRow[],
  dateField: string | null,
): ImportDateFormat => {
  const first = rows[0];

  if (first === undefined || dateField === null) {
    return "yyyy mm dd";
  }

  const date = first[dateField];

  const found =
    date === undefined || date === null
      ? undefined
      : DATE_FORMATS.find((format) => parseDate(date, format) !== null);

  return found ?? "mm dd yyyy";
};

const parseAmount = (amount: unknown, mapper: (parsed: number) => number): number | null => {
  if (amount === undefined || amount === null) {
    return null;
  }

  const parsed = Predicate.isString(amount)
    ? looselyParseAmount(amount)
    : Predicate.isNumber(amount)
      ? amount
      : null;

  return parsed === null ? null : mapper(parsed);
};

export interface AmountOptions {
  readonly splitMode: boolean;
  readonly inOutMode: boolean;
  readonly outValue: string;
  readonly flipAmount: boolean;
  readonly multiplier: number;
}

export const parseAmountFields = (row: RawRow, options: AmountOptions): number => {
  const value = { outflow: 0, inflow: 0 };

  if (options.splitMode && !options.inOutMode) {
    value.outflow = parseAmount(row.outflow, (n) => -Math.abs(n)) || 0;
    value.inflow = value.outflow ? 0 : parseAmount(row.inflow, (n) => Math.abs(n)) || 0;
  } else {
    const amount = parseAmount(row.amount, (n) => n) || 0;

    if (amount >= 0) {
      value.inflow = amount;
    } else {
      value.outflow = amount;
    }
  }

  if (options.inOutMode) {
    const amount = value.outflow || value.inflow;

    if (row.inOut === options.outValue) {
      value.outflow = -Math.abs(amount);
      value.inflow = 0;
    } else {
      value.inflow = Math.abs(amount);
      value.outflow = 0;
    }
  }

  if (options.flipAmount) {
    const { inflow } = value;
    value.inflow = Math.abs(value.outflow);
    value.outflow = -Math.abs(inflow);
  }

  const multiplier = options.multiplier || 1;

  return value.outflow * multiplier || value.inflow * multiplier;
};
