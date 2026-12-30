import { Console, Effect, Predicate } from "effect";
import * as d from "date-fns";
import Handlebars from "handlebars";
import { addDays, formatDate, parseDate } from "./dates.ts";
import { isBlank, isRuleValue } from "./value.ts";
import type { RuleField } from "./value.ts";
import { defined } from "../defined.ts";

export const templates = Handlebars.create();

const regexFormat = /^\/(?<source>.*)\/(?<flags>[gimuy]*)$/u;

type Helper = (...args: RuleField[]) => RuleField;

const mathHelper =
  (fn: (a: number, b: number) => number): Helper =>
  (first, ...rest) => {
    let result = Number(first);

    for (const each of rest) {
      result = fn(result, Number(each));
    }

    return result;
  };

const numberHelper =
  (fn: (value: number) => number): Helper =>
  (value) =>
    fn(Number(value));

const regexHelper =
  (
    plain: (value: string) => string | RegExp,
    apply: (value: string, regex: string | RegExp, replace: string) => string,
  ): Helper =>
  (value, regex, replace) => {
    if (value === undefined || value === null) {
      return null;
    }

    if (!Predicate.isString(regex) || !Predicate.isString(replace)) {
      return "";
    }

    const match = regexFormat.exec(regex);

    return apply(
      String(value),
      match === null
        ? plain(regex)
        : new RegExp(defined(match.groups?.source), defined(match.groups?.flags)),
      replace,
    );
  };

const dateOf = (date: RuleField): string | number =>
  Predicate.isNumber(date) || Predicate.isString(date) ? date : String(date);

const datePart =
  (pattern: string): Helper =>
  (date) =>
    isBlank(date) ? date : formatDate(dateOf(date), pattern);

const shift =
  (fn: (date: Date, n: number) => Date): Helper =>
  (date, n) =>
    date === undefined || date === "" || isBlank(n)
      ? date
      : formatDate(fn(parseDate(dateOf(date)), Number(n)), "yyyy-MM-dd");

const literal = (value: string) => value;

const helpers = new Map<string, Helper>([
  [
    "regex",
    regexHelper(
      // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
      (value) => new RegExp(value),
      (value, regex, replace) => value.replace(regex, replace),
    ),
  ],
  ["replace", regexHelper(literal, (value, regex, replace) => value.replace(regex, replace))],
  ["replaceAll", regexHelper(literal, (value, regex, replace) => value.replaceAll(regex, replace))],
  ["add", mathHelper((a, b) => a + b)],
  ["sub", mathHelper((a, b) => a - b)],
  ["div", mathHelper((a, b) => a / b)],
  ["mul", mathHelper((a, b) => a * b)],
  ["mod", mathHelper((a, b) => a % b)],
  ["floor", numberHelper(Math.floor)],
  ["ceil", numberHelper(Math.ceil)],
  ["round", numberHelper(Math.round)],
  ["abs", numberHelper(Math.abs)],
  ["min", mathHelper(Math.min)],
  ["max", mathHelper(Math.max)],
  ["fixed", (value, digits) => Number(value).toFixed(Number(digits))],
  ["day", datePart("d")],
  ["month", datePart("M")],
  ["year", datePart("yyyy")],
  [
    "format",
    (date, pattern) => {
      if (isBlank(date)) {
        return date;
      }

      return isBlank(pattern) ? pattern : formatDate(dateOf(date), String(pattern));
    },
  ],
  ["addDays", shift(d.addDays)],
  ["subDays", shift(d.subDays)],
  ["addMonths", shift(d.addMonths)],
  ["subMonths", shift(d.subMonths)],
  ["addWeeks", shift(d.addWeeks)],
  ["subWeeks", shift(d.subWeeks)],
  ["addYears", shift(d.addYears)],
  ["subYears", shift(d.subYears)],
  [
    "setDay",
    (date, day) => {
      if (date === undefined || date === "" || day === undefined) {
        return date;
      }

      return addDays(dateOf(date), Number(day) - Number(formatDate(dateOf(date), "d")));
    },
  ],
  [
    "debug",
    (value) => {
      Effect.runSync(Console.log(value));

      return null;
    },
  ],
  ["concat", (...args) => args.join("")],
]);

for (const [name, fn] of helpers) {
  templates.registerHelper(name, (...args: unknown[]) =>
    fn(...args.slice(0, -1).map((arg) => (isRuleValue(arg) ? arg : String(arg)))),
  );
}
