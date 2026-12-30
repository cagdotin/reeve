import { Predicate } from "effect";
import type { ImportDateFormat, ImportMapping } from "./types.ts";
import type { XmlValue } from "./parse/xml.ts";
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

export const leadingNumber = (text: string): number => {
  const number = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iu.exec(text);

  return number === null ? Number.NaN : Number(number[0]);
};

const safeAmount = (digits: string): number | null => {
  const amount = leadingNumber(digits);

  return Number.isNaN(amount) || Math.abs(amount * 100) > MAX_SAFE_NUMBER ? null : amount;
};

const digitsOf = (value: string) => value.replaceAll(/[^0-9-]/gu, "");

const withMinusSign = (amount: string) =>
  amount.startsWith("(") && amount.endsWith(")")
    ? amount.replaceAll("−", "").replace("(", "-").replace(")", "")
    : amount.replaceAll("−", "-");

export const looselyParseAmount = (text: string): number | null => {
  const amount = withMinusSign(text.trim());
  const decimals = /[.,](?:\d{4,9}|\d{1,2})[^\d.,]*$/u.exec(amount);

  if (decimals === null) {
    return safeAmount(digitsOf(amount));
  }

  const whole = digitsOf(amount.slice(0, decimals.index));

  return safeAmount(`${whole}.${digitsOf(amount.slice(decimals.index + 1))}`);
};

export const amountToInteger = (amount: number): number => Math.round(amount * 100);

const twoDigits = (part: string | undefined) => (part?.length === 1 ? `0${part}` : part);

const MONTH_NAMES: readonly (readonly [RegExp, string])[] = [
  [/\bjan(?:\.|uary)?\b/iu, "01"],
  [/\bfeb(?:\.|ruary)?\b/iu, "02"],
  [/\bmar(?:\.|ch)?\b/iu, "03"],
  [/\bapr(?:\.|il)?\b/iu, "04"],
  [/\bmay\.?\b/iu, "05"],
  [/\bjun(?:\.|e)?\b/iu, "06"],
  [/\bjul(?:\.|y)?\b/iu, "07"],
  [/\baug(?:\.|ust)?\b/iu, "08"],
  [/\bsep(?:\.|t\.?|tember)?\b/iu, "09"],
  [/\boct(?:\.|ober)?\b/iu, "10"],
  [/\bnov(?:\.|ember)?\b/iu, "11"],
  [/\bdec(?:\.|ember)?\b/iu, "12"],
];

const withMonthNumbers = (text: string) => {
  let numbered = text;

  for (const [name, month] of MONTH_NAMES) {
    numbered = numbered.replace(name, month);
  }

  return numbered;
};

const datePartsOf = (text: string, first: number, second: number): readonly string[] => {
  const parts = withMonthNumbers(text)
    .replace(/^[^\d]+/u, "")
    .replace(/[^\d]+$/u, "")
    .split(/[^\d]+/u);

  if (parts.length >= 3) {
    return parts;
  }

  const all = text.replaceAll(/[^\d]/gu, "");

  return [all.slice(0, first), all.slice(first, first + second), all.slice(first + second)];
};

interface DateParts {
  readonly year: string | undefined;
  readonly month: string | undefined;
  readonly day: string | undefined;
}

const DATE_READERS: Readonly<Record<ImportDateFormat, (text: string) => DateParts>> = {
  "yyyy mm dd": (text) => {
    const [year, month, day] = datePartsOf(text, 4, 2);

    return { year, month, day };
  },
  "yy mm dd": (text) => {
    const [year, month, day] = datePartsOf(text, 2, 2);

    return { year: `20${year}`, month, day };
  },
  "mm dd yyyy": (text) => {
    const [month, day, year] = datePartsOf(text, 2, 2);

    return { year, month, day };
  },
  "mm dd yy": (text) => {
    const [month, day, year] = datePartsOf(text, 2, 2);

    return { year: `20${year}`, month, day };
  },
  "dd mm yyyy": (text) => {
    const [day, month, year] = datePartsOf(text, 2, 2);

    return { year, month, day };
  },
  "dd mm yy": (text) => {
    const [day, month, year] = datePartsOf(text, 2, 2);

    return { year: `20${year}`, month, day };
  },
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- A cell of any type is this function's input: whatever is not text reads as no date.
export const parseDate = (value: unknown, order: ImportDateFormat): string | null => {
  if (!Predicate.isString(value)) {
    return null;
  }

  const { year, month, day } = DATE_READERS[order](value);
  const parsed = `${year}-${twoDigits(month)}-${twoDigits(day)}`;

  return d.isValid(d.parseISO(parsed)) ? parsed : null;
};

export type RawCell = XmlValue | number | null | undefined;

export type RawRow = Readonly<Record<string, RawCell>>;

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

export const applyFieldMappings = (row: RawRow, mapping: ImportMapping): RawRow =>
  Object.fromEntries(
    Object.entries(mapping).map(([field, target]) => [
      field === "payee" ? "payee_name" : field,
      row[target ?? field],
    ]),
  );

const columnOf = (entry: readonly [string, RawCell] | undefined) => entry?.[0] ?? null;

export const initialMapping = (rows: readonly RawRow[]): ImportMapping => {
  const [first] = rows;

  if (first === undefined) {
    return EMPTY_MAPPING;
  }

  const fields = Object.entries(first);
  const named = (part: string) => fields.find(([name]) => name.toLowerCase().includes(part));

  const date = columnOf(
    named("date") ?? fields.find(([, value]) => /^\d+[-/]\d+[-/]\d+$/u.test(String(value))),
  );

  const amount = columnOf(
    named("amount") ?? fields.find(([, value]) => /^-?[.,\d]+$/u.test(String(value))),
  );

  const category = columnOf(named("category"));

  const payee = columnOf(
    named("payee") ??
      fields.find(([name]) => name !== date && name !== amount && name !== category),
  );

  const notes = columnOf(
    named("notes") ??
      fields.find(
        ([name]) => name !== date && name !== amount && name !== category && name !== payee,
      ),
  );

  const inOut = columnOf(
    fields.find(([name]) => name !== date && name !== amount && name !== payee && name !== notes),
  );

  return { ...EMPTY_MAPPING, date, amount, payee, notes, inOut, category };
};

export const initialDateFormat = (
  rows: readonly RawRow[],
  dateField: string | null,
): ImportDateFormat => {
  const [first] = rows;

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

const numberIn = (cell: RawCell): number | null => {
  if (Predicate.isString(cell)) {
    return looselyParseAmount(cell);
  }

  return Predicate.isNumber(cell) ? cell : null;
};

const amountIn = (cell: RawCell): number => {
  const amount = numberIn(cell) ?? 0;

  return amount === 0 ? 0 : amount;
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
    const outflow = Math.abs(amountIn(row.outflow));
    value.outflow = outflow === 0 ? 0 : -outflow;
    value.inflow = outflow === 0 ? Math.abs(amountIn(row.inflow)) : 0;
  } else {
    const amount = amountIn(row.amount);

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
