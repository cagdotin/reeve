import { Predicate } from "effect";
import type { RawCell, RawRow } from "./fields.ts";

const MAX_SAFE_NUMBER = 2 ** 51 - 1;

const NUMBER =
  /^(?<before>\D*?)(?<figures>(?:(?<!\p{L})[.,])?\d(?:[\d.,'’´`_\s]*\d)?)(?<after>\D*)$/u;

const BESIDE_A_NUMBER = /^[\p{L}\p{Sc}\p{Pd}−\s.,/'"=*+()]*$/u;

const MINUS = /[\p{Pd}−]/gu;

const DIRECTION_WORD =
  /(?<!\p{L})(?:abbuchung|ausgang|belastung|c|cr|credit|d|db|debit|deposit|dr|eingang|gutschrift|h|haben|in|lastschrift|minus|negative?|out|plus|s|soll|withdrawal)(?![\p{L}/])/iu;

const PRICE_WITHOUT_CENTS = /^\s*[.,]\s*[\p{Pd}−]/u;

const DIRECTION_MARKS = /[\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

const CURRENCY_LIKE_A_WORD = /(?<!\p{L})[CS]\$|\((?:\p{Lu}{3}|\p{Sc})\)/gu;

const isNegative = (before: string, after: string): boolean | null => {
  const beside = `${before} ${after}`;
  const minuses = beside.match(MINUS)?.length ?? 0;
  const opens = before.includes("(");
  const isUnclear =
    !BESIDE_A_NUMBER.test(beside) ||
    DIRECTION_WORD.test(beside) ||
    PRICE_WITHOUT_CENTS.test(after) ||
    minuses > 1 ||
    (minuses === 1 && beside.includes("+")) ||
    opens !== after.includes(")");
  return isUnclear ? null : opens || minuses === 1;
};

const digitsOf = (figures: string) => figures.replaceAll(/\D/gu, "");

const marksOf = (figures: string) => new Set(figures.replaceAll(/\d/gu, ""));

const wholeNumber = (figures: string): string | null => {
  const marks = marksOf(figures);
  const isGrouped = marks.size === 1 && /\D\d{3}$/u.test(figures);
  return marks.size === 0 || isGrouped ? digitsOf(figures) : null;
};

type ThreePlaces = "thousands" | "decimals" | "unclear";

const plainNumber = (figures: string, threePlaces: ThreePlaces): string | null => {
  const last = /(?<mark>[.,])(?<places>\d+)$/u.exec(figures);
  if (last === null) {
    return wholeNumber(figures);
  }
  const { mark = "", places = "" } = last.groups ?? {};
  const whole = figures.slice(0, last.index);
  const marks = marksOf(whole);
  if (marks.size > 1) {
    return null;
  }
  if (marks.has(mark)) {
    return places.length === 3 ? digitsOf(figures) : null;
  }
  const couldBeThousands = places.length === 3 && /^[1-9]\d{0,2}$/u.test(whole);
  if (couldBeThousands && threePlaces !== "decimals") {
    return threePlaces === "thousands" ? digitsOf(figures) : null;
  }
  return `${digitsOf(whole)}.${places}`;
};

const partsOf = (text: string) => {
  const { after, before, figures } =
    NUMBER.exec(text.replaceAll(DIRECTION_MARKS, "").trim())?.groups ?? {};
  return {
    after: after?.replaceAll(CURRENCY_LIKE_A_WORD, " ") ?? "",
    before: before?.replaceAll(CURRENCY_LIKE_A_WORD, " ") ?? "",
    figures,
  };
};

const parseAmount = (text: string, threePlaces: ThreePlaces): number | null => {
  const { after, before, figures } = partsOf(text);
  const negative = isNegative(before, after);
  const plain =
    figures === undefined ? null : plainNumber(figures.replaceAll(/\s/gu, " "), threePlaces);
  if (negative === null || plain === null) {
    return null;
  }
  const amount = Number(plain);
  if (amount * 100 > MAX_SAFE_NUMBER) {
    return null;
  }
  return negative && amount !== 0 ? -amount : amount;
};

export const looselyParseAmount = (text: string): number | null => parseAmount(text, "thousands");

const decimalMarkOf = (text: string): string | null => {
  const { figures = "" } = partsOf(text);
  const { mark, places = "" } = /(?<mark>[.,])(?<places>\d+)$/u.exec(figures)?.groups ?? {};
  const repeated = figures.split(mark ?? "").length > 2;
  if (mark === undefined || (repeated && places.length !== 3)) {
    return null;
  }
  if (repeated) {
    return mark === "," ? "." : ",";
  }
  const isClear = places.length !== 3 || !/^[1-9]\d{0,2}[.,]\d{3}$/u.test(figures);
  return isClear ? mark : null;
};

export const ofxAmountReader = (amounts: readonly string[]) => {
  const marks = new Set(amounts.flatMap((text) => decimalMarkOf(text) ?? []));
  const [decimal = null] = marks.size === 1 ? marks : [];
  return (text: string): number | null => {
    const mark = /[.,](?=\d+\D*$)/u.exec(text)?.[0];
    if (decimal === null) {
      return parseAmount(text, mark === "," ? "unclear" : "decimals");
    }
    return parseAmount(text, mark === decimal ? "decimals" : "thousands");
  };
};

export const amountToInteger = (amount: number): number => Math.round(amount * 100);

const isBlank = (cell: RawCell) =>
  cell === undefined ||
  cell === null ||
  (Predicate.isString(cell) && /^[\s\p{Pd}−]*$/u.test(cell.replaceAll(DIRECTION_MARKS, "")));

const numberIn = (cell: RawCell): number | null => {
  if (Predicate.isString(cell)) {
    return looselyParseAmount(cell);
  }
  return Predicate.isNumber(cell) ? cell : null;
};

export interface AmountOptions {
  readonly splitMode: boolean;
  readonly inOutMode: boolean;
  readonly outValue: string;
  readonly flipAmount: boolean;
  readonly multiplier: number;
}

const splitAmount = ({ inflow, outflow }: RawRow): number | null => {
  if (isBlank(inflow) && isBlank(outflow)) {
    return null;
  }
  const received = isBlank(inflow) ? 0 : numberIn(inflow);
  const paid = isBlank(outflow) ? 0 : numberIn(outflow);
  if (received === null || paid === null || (received !== 0 && paid !== 0)) {
    return null;
  }
  return Math.abs(received) - Math.abs(paid);
};

const amountCells = (row: RawRow, options: AmountOptions) =>
  options.splitMode && !options.inOutMode ? [row.inflow, row.outflow] : [row.amount];

export const amountWords = (row: RawRow, options: AmountOptions): string =>
  amountCells(row, options)
    .flatMap((cell) => (isBlank(cell) ? [] : [String(cell)]))
    .join(" and ") || "(empty)";

const directed = (row: RawRow, options: AmountOptions): number | null => {
  if (options.splitMode && !options.inOutMode) {
    return splitAmount(row);
  }
  const amount = numberIn(row.amount);
  if (amount === null || !options.inOutMode) {
    return amount;
  }
  return row.inOut === options.outValue ? -Math.abs(amount) : Math.abs(amount);
};

export const parseAmountFields = (row: RawRow, options: AmountOptions): number | null => {
  const amount = directed(row, options);
  if (amount === null) {
    return null;
  }
  const signed = (options.flipAmount ? -amount : amount) * (options.multiplier || 1);
  return signed === 0 ? 0 : signed;
};
