import { Console, Effect, Predicate } from "effect";
import * as d from "date-fns";
import Handlebars from "handlebars";
import { addDays, formatDate, parseDate, subDays } from "./dates.ts";
import { defined } from "../defined.ts";

export const templates = Handlebars.create();

const regexFormat = /^\/(?<source>.*)\/(?<flags>[gimuy]*)$/u;

const mathHelper =
  (fn: (a: number, b: number) => number) =>
  (a: unknown, ...b: unknown[]) =>
    b.map(Number).reduce(fn, Number(a));

const regexHelper =
  (
    toRegex: (regex: string, flags: string) => string | RegExp,
    plain: (value: string) => string | RegExp,
    apply: (value: string, regex: string | RegExp, replace: string) => string,
  ) =>
  (value: unknown, regex: unknown, replace: unknown) => {
    if (value === undefined || value === null) {
      return null;
    }

    if (!Predicate.isString(regex) || !Predicate.isString(replace)) {
      return "";
    }

    const match = regexFormat.exec(regex);

    return apply(
      String(value),
      match ? toRegex(defined(match.groups?.source), defined(match.groups?.flags)) : plain(regex),
      replace,
    );
  };

const shift =
  (fn: (date: Date, n: number) => Date) =>
  (date?: string, n?: number): string | undefined =>
    date === undefined || date === "" || !n
      ? date
      : formatDate(fn(parseDate(date), n), "yyyy-MM-dd");

const helpers: Record<string, (...args: any[]) => unknown> = {
  regex: regexHelper(
    (regex, flags) => new RegExp(regex, flags),
    // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
    (value) => new RegExp(value),
    (value, regex, replace) => value.replace(regex, replace),
  ),
  replace: regexHelper(
    (regex, flags) => new RegExp(regex, flags),
    (value) => value,
    (value, regex, replace) => value.replace(regex, replace),
  ),
  replaceAll: regexHelper(
    (regex, flags) => new RegExp(regex, flags),
    (value) => value,
    (value, regex, replace) => value.replaceAll(regex, replace),
  ),
  add: mathHelper((a, b) => a + b),
  sub: mathHelper((a, b) => a - b),
  div: mathHelper((a, b) => a / b),
  mul: mathHelper((a, b) => a * b),
  mod: mathHelper((a, b) => a % b),
  floor: (a: unknown) => Math.floor(Number(a)),
  ceil: (a: unknown) => Math.ceil(Number(a)),
  round: (a: unknown) => Math.round(Number(a)),
  abs: (a: unknown) => Math.abs(Number(a)),
  min: mathHelper((a, b) => Math.min(a, b)),
  max: mathHelper((a, b) => Math.max(a, b)),
  fixed: (a: unknown, digits: unknown) => Number(a).toFixed(Number(digits)),
  day: (date?: string) => date && formatDate(date, "d"),
  month: (date?: string) => date && formatDate(date, "M"),
  year: (date?: string) => date && formatDate(date, "yyyy"),
  format: (date?: string, f?: string) => date && f && formatDate(date, f),
  addDays: (date?: string, days?: number) =>
    date === undefined || date === "" || !days ? date : addDays(date, days),
  subDays: (date?: string, days?: number) =>
    date === undefined || date === "" || !days ? date : subDays(date, days),
  addMonths: shift(d.addMonths),
  subMonths: shift(d.subMonths),
  addWeeks: shift(d.addWeeks),
  subWeeks: shift(d.subWeeks),
  addYears: shift(d.addYears),
  subYears: shift(d.subYears),
  setDay: (date?: string, day?: number) => {
    if (date === undefined || date === "" || day === undefined) {
      return date;
    }

    return addDays(date, day - Number(formatDate(date, "d")));
  },
  debug: (value: unknown) => {
    Effect.runSync(Console.log(value));
  },
  concat: (...args: unknown[]) => args.join(""),
};

for (const [name, fn] of Object.entries(helpers)) {
  templates.registerHelper(name, (...args: unknown[]) => fn(...args.slice(0, -1)));
}
