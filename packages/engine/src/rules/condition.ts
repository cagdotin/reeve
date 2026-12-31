import { Predicate } from "effect";
import * as dateFns from "date-fns";
import {
  addDays,
  errorMessage,
  formatDate,
  isAfter,
  isBefore,
  isRecurrence,
  parseDate,
  recurSchedule,
  subDays,
} from "./dates.ts";
import type { RecurSchedule, Recurrence } from "./dates.ts";
import {
  extractTagsForFilter,
  fieldType,
  getApproxNumberThreshold,
  isAccountNumber,
  isValidOp,
  sortNumbers,
} from "./fields.ts";
import type { FieldType } from "./fields.ts";
import { readableDate } from "../schedules/recurrence.ts";
import { assert, RuleError } from "./rule-error.ts";
import { isBlank, isList } from "./value.ts";
import type { RuleField, RuleFields, RuleValue } from "./value.ts";

export { assert, RuleError } from "./rule-error.ts";

type ParsedDate =
  | { readonly type: "date" | "month" | "year"; readonly date: string }
  | { readonly type: "recur"; readonly schedule: RecurSchedule };

type ParsedNumber =
  | { readonly type: "literal"; readonly value: number }
  | { readonly type: "between"; readonly num1: number; readonly num2: number };

export const parseDateString = (value: RuleValue): ParsedDate | null => {
  if (!Predicate.isString(value)) {
    return null;
  }
  if (value.length === 10) {
    return dateFns.isValid(dateFns.parseISO(value)) ? { type: "date", date: value } : null;
  }
  if (value.length === 7) {
    return dateFns.isValid(dateFns.parseISO(`${value}-01`)) ? { type: "month", date: value } : null;
  }
  if (value.length === 4) {
    return dateFns.isValid(dateFns.parseISO(`${value}-01-01`))
      ? { type: "year", date: value }
      : null;
  }
  return null;
};

const parseRecurDate = (value: Recurrence): ParsedDate => {
  const date = readableDate(value);
  assert(
    isRecurrence(date),
    "parse-recur-date",
    `Not a recurring date reeve can read: ${JSON.stringify(value)}`,
  );
  try {
    return { type: "recur", schedule: recurSchedule(date) };
  } catch (error) {
    throw new RuleError({ type: "parse-recur-date", message: errorMessage(error) });
  }
};

export const parseBetweenAmount = (value: RuleValue): ParsedNumber | null => {
  if (!Predicate.hasProperty(value, "num1") || !Predicate.hasProperty(value, "num2")) {
    return null;
  }
  const { num1, num2 } = value;
  if (!Predicate.isNumber(num1) || !Predicate.isNumber(num2)) {
    return null;
  }
  return { type: "between", num1, num2 };
};

export interface ConditionOptions {
  readonly inflow?: boolean;
  readonly outflow?: boolean;
}

type FieldTest = (field: RuleField) => boolean;

interface Matcher {
  readonly value: RuleValue;
  readonly test: FieldTest;
}

interface Operand {
  readonly op: string;
  readonly field: string;
  readonly value: RuleValue;
}

const ORDERING_OPS = new Set(["gt", "gte", "lt", "lte"]);

const parsedDate = (value: RuleValue): ParsedDate | null => {
  if (isRecurrence(value)) {
    return parseRecurDate(value);
  }
  return parseDateString(value);
};

const matchesPeriod = (parsed: Exclude<ParsedDate, { type: "recur" }>, day: string): boolean => {
  if (parsed.type === "date") {
    return day === parsed.date;
  }
  return formatDate(day, parsed.type === "month" ? "yyyy-MM" : "yyyy") === parsed.date;
};

const recursOn = (schedule: RecurSchedule, op: string, day: string): boolean => {
  const date = parseDate(day);
  return op === "isapprox"
    ? schedule.occursBetween(dateFns.subDays(date, 2), dateFns.addDays(date, 2))
    : schedule.occursOn({ date });
};

const dayMatches = (parsed: ParsedDate, op: string, day: string): boolean => {
  if (parsed.type === "recur") {
    return recursOn(parsed.schedule, op, day);
  }
  const { date } = parsed;
  switch (op) {
    case "isapprox": {
      return day >= subDays(date, 2) && day <= addDays(date, 2);
    }
    case "gt": {
      return isAfter(day, date);
    }
    case "gte": {
      return day === date || isAfter(day, date);
    }
    case "lt": {
      return isBefore(day, date);
    }
    case "lte": {
      return day === date || isBefore(day, date);
    }
    default: {
      return matchesPeriod(parsed, day);
    }
  }
};

const dateMatcher = ({ op, field, value }: Operand): Matcher => {
  const parsed = parsedDate(value);
  assert(parsed !== null, "date-format", `Invalid date format (field: ${field})`);
  if (op === "isapprox") {
    assert(
      parsed.type === "date" || parsed.type === "recur",
      "date-format",
      `Invalid date value for "isapprox" (field: ${field})`,
    );
  } else if (ORDERING_OPS.has(op)) {
    assert(
      parsed.type === "date",
      "date-format",
      `Invalid date value for "${op}" (field: ${field})`,
    );
  }
  return { value, test: (day) => Predicate.isString(day) && dayMatches(parsed, op, day) };
};

const literalTest =
  (op: string, value: number): FieldTest =>
  (field) => {
    if (op === "is") {
      return field === value;
    }
    const number = Number(field);
    if (op === "isapprox") {
      const threshold = getApproxNumberThreshold(value);
      return number >= value - threshold && number <= value + threshold;
    }
    if (field === null) {
      return false;
    }
    switch (op) {
      case "gt": {
        return number > value;
      }
      case "gte": {
        return number >= value;
      }
      case "lt": {
        return number < value;
      }
      default: {
        return number <= value;
      }
    }
  };

const numberMatcher = ({ op, field, value }: Operand): Matcher => {
  const parsed: ParsedNumber | null = Predicate.isNumber(value)
    ? { type: "literal", value }
    : parseBetweenAmount(value);
  assert(
    parsed !== null,
    "not-number",
    `Value must be a number or between amount: ${JSON.stringify(value)} (field: ${field})`,
  );

  if (op === "isbetween") {
    assert(
      parsed.type === "between",
      "number-format",
      `Invalid between value for "${op}" (field: ${field})`,
    );
    const [low, high] = sortNumbers(parsed.num1, parsed.num2);
    return { value, test: (amount) => Number(amount) >= low && Number(amount) <= high };
  }

  assert(
    parsed.type === "literal",
    "number-format",
    `Invalid number value for "${op}" (field: ${field})`,
  );
  return { value, test: literalTest(op, parsed.value) };
};

const sidedTest =
  (test: FieldTest, options: ConditionOptions | null | undefined): FieldTest =>
  (field) => {
    if (options?.outflow === true) {
      return !(Number(field) > 0) && test(-Number(field));
    }
    if (options?.inflow === true && Number(field) < 0) {
      return false;
    }
    return test(field);
  };

const tagPattern = (tag: string) =>
  new RegExp(
    `(?<!#)${tag.toLowerCase().replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&")}([\\s#]|$)`,
    "u",
  );

const patternFits = (pattern: RuleValue, text: string): boolean => {
  try {
    // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
    return new RegExp(pattern === undefined ? "" : String(pattern)).test(text);
  } catch {
    return false;
  }
};

const presentFieldTest = (op: string, value: RuleValue): FieldTest => {
  const isListed: FieldTest = (field) => isList(value) && value.some((each) => each === field);
  const holdsText: FieldTest = (field) => String(field).includes(String(value));
  const tagPatterns = () => extractTagsForFilter(String(value)).map(tagPattern);
  switch (op) {
    case "contains": {
      return holdsText;
    }
    case "doesNotContain": {
      return (field) => !holdsText(field);
    }
    case "oneOf": {
      return isListed;
    }
    case "notOneOf": {
      return (field) => !isListed(field);
    }
    case "hasTags": {
      return (field) => tagPatterns().every((pattern) => pattern.test(String(field)));
    }
    case "hasAnyTag": {
      return (field) => tagPatterns().some((pattern) => pattern.test(String(field)));
    }
    case "matches": {
      return (field) => patternFits(value, String(field));
    }
    default: {
      return () => false;
    }
  }
};

const plainTest = (op: string, value: RuleValue): FieldTest => {
  if (op === "is") {
    return (field) => field === value;
  }
  if (op === "isNot") {
    return (field) => field !== value;
  }
  const test = presentFieldTest(op, value);
  return (field) => field !== null && test(field);
};

const NON_EMPTY_OPS = new Set(["contains", "matches", "doesNotContain", "hasTags", "hasAnyTag"]);

const idValue = ({ op, field, value }: Operand): RuleValue => {
  if (op === "oneOf" || op === "notOneOf" || op === "and") {
    assert(isList(value), "no-empty-array", `oneOf must have an array value (field: ${field})`);
  } else if (NON_EMPTY_OPS.has(op)) {
    assert(
      !Predicate.isObject(value) && !isList(value),
      "not-string",
      `Invalid string value (field: ${field})`,
    );
  }
  return value;
};

const stringValue = ({ op, field, value }: Operand): RuleValue => {
  if (op === "oneOf" || op === "notOneOf") {
    assert(
      isList(value),
      "no-empty-array",
      `oneOf must have an array value (field: ${field}): ${JSON.stringify(value)}`,
    );
    return value.flatMap((each) =>
      isBlank(each) || Predicate.isObject(each) ? [] : [String(each).toLowerCase()],
    );
  }
  assert(Predicate.isString(value), "not-string", `Invalid string value (field: ${field})`);
  if (NON_EMPTY_OPS.has(op)) {
    assert(
      value.length > 0,
      "no-empty-string",
      `${op} must have non-empty string (field: ${field})`,
    );
  }
  return op === "hasTags" || op === "hasAnyTag" ? value : value.toLowerCase();
};

const withoutSpaces = (value: RuleValue): RuleValue => {
  if (isList(value)) {
    return value.map(withoutSpaces);
  }
  return Predicate.isString(value) ? value.replaceAll(/\s+/gu, "") : value;
};

const plainMatcher = (op: string, value: RuleValue): Matcher => ({
  value,
  test: plainTest(op, value),
});

const booleanMatcher = ({ op, field, value }: Operand): Matcher => {
  assert(
    Predicate.isBoolean(value),
    "not-boolean",
    `Value must be a boolean: ${JSON.stringify(value)} (field: ${field})`,
  );
  return plainMatcher(op, value);
};

const stringMatcher = (operand: Operand): Matcher => {
  const { op, field } = operand;
  const parsed = stringValue(operand);
  return plainMatcher(
    op,
    isAccountNumber(field) && op !== "matches" ? withoutSpaces(parsed) : parsed,
  );
};

const MATCHERS: Record<
  FieldType,
  (operand: Operand, options: ConditionOptions | null | undefined) => Matcher
> = {
  date: dateMatcher,
  id: (operand) => plainMatcher(operand.op, idValue(operand)),
  string: stringMatcher,
  number: (operand, options) => {
    const { value, test } = numberMatcher(operand);
    return { value, test: sidedTest(test, options) };
  },
  boolean: booleanMatcher,
};

const spacelessField = (field: RuleField): RuleField =>
  Predicate.isString(field) ? field.replaceAll(/\s+/gu, "") : field;

const NAME_OPS = new Set(["contains", "doesNotContain", "matches"]);

const nameTest = (op: string, value: RuleValue, name: string): boolean => {
  if (op === "matches") {
    return patternFits(value, name);
  }
  const found = name.toLowerCase().includes(String(value).toLowerCase());
  return op === "contains" ? found : !found;
};

const namesNothing = (op: string, value: RuleValue): boolean => {
  if (op === "oneOf" || op === "notOneOf") {
    return isList(value) && value.length === 0;
  }
  return (
    (op === "hasTags" || op === "hasAnyTag") && extractTagsForFilter(String(value)).length === 0
  );
};

export class Condition {
  readonly field: string;
  readonly op: string;
  readonly options: ConditionOptions | null | undefined;
  readonly type: FieldType;
  readonly value: RuleValue;
  private readonly test: FieldTest;

  constructor(op: string, field: string, value: RuleValue, options?: ConditionOptions | null) {
    const type = fieldType(field);
    assert(type !== undefined, "internal", `Invalid condition field: ${field}`);
    assert(
      isValidOp(field, op),
      "internal",
      `Invalid condition operator: ${op} (type: ${type}, field: ${field})`,
    );
    if (type !== "id" && type !== "string") {
      assert(value !== undefined && value !== null, "no-null", `Field cannot be empty: ${field}`);
    }
    const matcher = MATCHERS[type]({ op, field, value }, options);
    this.op = op;
    this.field = field;
    this.value = matcher.value;
    this.test = matcher.test;
    this.options = options;
    this.type = type;
  }

  private comparable(object: RuleFields): RuleField {
    const field = object[this.field];
    if (isAccountNumber(this.field)) {
      return isBlank(field) ? undefined : spacelessField(field);
    }
    return this.type === "string" ? (field ?? "") : field;
  }

  private readsNoCategory(object: RuleFields): boolean {
    return (
      this.field === "category" &&
      this.value === null &&
      (object.parent === true || (this.op === "is" && object.transfer === true))
    );
  }

  eval(object: RuleFields): boolean {
    if (this.type === "id" && NAME_OPS.has(this.op)) {
      const name = object._names?.[this.field] ?? null;
      return name !== null && nameTest(this.op, this.value, name);
    }
    if (namesNothing(this.op, this.value) || this.readsNoCategory(object)) {
      return false;
    }
    const field = this.comparable(object);
    if (field === undefined) {
      return false;
    }
    if (this.op === "onBudget" || this.op === "offBudget") {
      return object._account?.offbudget === (this.op === "onBudget" ? 0 : 1);
    }
    return this.test(Predicate.isString(field) ? field.toLowerCase() : field);
  }
}

export const conditionsHold = (
  conditions: readonly Condition[],
  conditionsOp: "and" | "or",
  object: RuleFields,
): boolean =>
  conditionsOp === "or"
    ? conditions.some((condition) => condition.eval(object))
    : conditions.length > 0 && conditions.every((condition) => condition.eval(object));
