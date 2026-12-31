import { Predicate } from "effect";
import type { ImportDateFormat, ImportMapping } from "./types.ts";
import type { XmlValue } from "./parse/xml.ts";
import { looselyParseAmount } from "./amounts.ts";
import * as d from "date-fns";

export const DATE_FORMATS: readonly ImportDateFormat[] = [
  "yyyy mm dd",
  "yy mm dd",
  "mm dd yyyy",
  "mm dd yy",
  "dd mm yyyy",
  "dd mm yy",
];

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

const monthNameAt = (text: string): number | null => {
  for (const [name] of MONTH_NAMES) {
    const found = name.exec(text);
    if (found !== null) {
      return text.slice(0, found.index).match(/\d+/gu)?.length ?? 0;
    }
  }
  return null;
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- A cell of any type is this function's input: whatever is not text reads as no date.
export const parseDate = (value: unknown, order: ImportDateFormat): string | null => {
  if (!Predicate.isString(value)) {
    return null;
  }
  const named = monthNameAt(value);
  const { year = "", month, day } = DATE_READERS[order](value);
  if ((named !== null && order.split(" ")[named] !== "mm") || !/^(?:19|20)\d{2}$/u.test(year)) {
    return null;
  }
  const parsed = `${year}-${twoDigits(month)}-${twoDigits(day)}`;
  return d.isValid(d.parseISO(parsed)) ? parsed : null;
};

export type RawCell = XmlValue | number | null | undefined;

export type RawRow = Readonly<Record<string, RawCell>>;

const EMPTY_MAPPING: ImportMapping = {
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
    named("amount") ??
      fields.find(
        ([name, value]) =>
          name !== date &&
          Predicate.isString(value) &&
          /^-?[.,\d]+$/u.test(value) &&
          looselyParseAmount(value) !== null,
      ),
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

interface DateOrder {
  readonly format: ImportDateFormat | null;
  readonly choices: readonly ImportDateFormat[];
}

export const dateOrderOf = (dates: readonly RawCell[]): DateOrder => {
  const texts = [...new Set(dates)].filter(Predicate.isString);
  const readings = DATE_FORMATS.map((format) => {
    const days = texts.map((text) => parseDate(text, format));
    return { format, days: days.join(" "), read: days.filter((day) => day !== null).length };
  });
  const most = Math.max(...readings.map(({ read }) => read));
  const fitting = readings.filter(({ read }) => read === most);
  const [first] = fitting;
  if (most === 0 || first === undefined) {
    return { format: "yyyy mm dd", choices: [] };
  }
  return fitting.every(({ days }) => days === first.days)
    ? { format: first.format, choices: [] }
    : { format: null, choices: fitting.map(({ format }) => format) };
};
