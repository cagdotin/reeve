import { Predicate } from "effect";
import * as dateFns from "date-fns";
import { isCalendarDay } from "@reeve/contract/rules";
import { currentDay, errorMessage, formatDate, parseDate } from "./dates.ts";
import { fieldType } from "./fields.ts";
import type { FieldType } from "./fields.ts";
import { amountToInteger, executeFormula } from "./formula.ts";
import type { FormulaResult } from "./formula.ts";
import { templates } from "./handlebars.ts";
import { assert } from "./rule-error.ts";
import { isBlank, setField } from "./value.ts";
import type { RuleTransaction, RuleValue } from "./value.ts";
import { defined } from "../defined.ts";

export const ACTION_OPS = [
  "set",
  "set-split-amount",
  "link-schedule",
  "prepend-notes",
  "append-notes",
  "delete-transaction",
] as const;

type ActionOp = (typeof ACTION_OPS)[number];

const isActionOp = (op: string): op is ActionOp => ACTION_OPS.some((each) => each === op);

export interface ActionOptions {
  readonly template?: string;
  readonly formula?: string;
  readonly splitIndex?: number;
  readonly method?: string;
}

type Template = (context: RuleTransaction) => string;

const validDate = (value: string): string | null => {
  const parsed = parseDate(value);
  const day = dateFns.isValid(parsed) ? formatDate(parsed, "yyyy-MM-dd") : null;
  return day !== null && isCalendarDay(day) ? day : null;
};

const countable = (amount: number): number => {
  if (!Number.isSafeInteger(Math.round(amount))) {
    throw new RangeError(`${amount} is no amount`);
  }
  return amount;
};

const leadingNumber = (text: string): number =>
  // oxlint-disable-next-line unicorn/prefer-number-coercion -- A template or formula may print text after the number ("12 EUR"), and empty text is no number: Number() reads those as NaN and 0.
  Number.parseFloat(text);

const compiledTemplate = (options: ActionOptions | null | undefined): Template | undefined => {
  if (options?.template === undefined || options.template === "") {
    return undefined;
  }
  const template: Template = templates.compile(options.template, { noEscape: true });
  try {
    template({});
  } catch {
    assert(false, "invalid-template", "Invalid Handlebars template");
  }
  return template;
};

interface ActionTarget {
  readonly field: string | null;
  readonly type: FieldType | null;
}

const targetOf = (op: ActionOp, field: string | null): ActionTarget => {
  switch (op) {
    case "set": {
      const type = field === null ? undefined : fieldType(field);
      assert(type !== undefined, "internal", `Invalid field for action: ${field}`);
      return { field, type };
    }
    case "set-split-amount": {
      return { field: null, type: "number" };
    }
    case "link-schedule": {
      return { field: null, type: "id" };
    }
    case "prepend-notes":
    case "append-notes": {
      return { field: "notes", type: "id" };
    }
    case "delete-transaction": {
      return { field: null, type: null };
    }
    default: {
      return op satisfies never;
    }
  }
};

const templatedValue = (type: FieldType | null, text: string): RuleValue => {
  if (type === "number") {
    const number = leadingNumber(text);
    return Number.isNaN(number) ? 0 : countable(number);
  }
  if (type === "date") {
    return validDate(text) ?? "9999-12-31";
  }
  return type === "boolean" ? text === "true" : text;
};

const plainValue = (field: string, type: FieldType | null, value: RuleValue): RuleValue => {
  switch (type) {
    case "date": {
      assert(
        Predicate.isString(value) && isCalendarDay(value),
        "not-date",
        `Value must be a day: ${JSON.stringify(value)} (field: ${field})`,
      );
      return value;
    }
    case "number": {
      assert(
        Number.isSafeInteger(value),
        "not-number",
        `Value must be a whole number: ${JSON.stringify(value)} (field: ${field})`,
      );
      return value;
    }
    case "id":
    case "string": {
      const text = Predicate.isNumber(value) ? String(value) : value;
      assert(
        Predicate.isNullish(text) || Predicate.isString(text),
        "not-string",
        `Value must be text: ${JSON.stringify(value)} (field: ${field})`,
      );
      return text;
    }
    case "boolean":
    case null: {
      return value;
    }
    default: {
      return type satisfies never;
    }
  }
};

const MAX_SPLIT_LINE = 1000;

const checkSplitLine = ({ splitIndex = 0 }: ActionOptions) => {
  assert(
    Number.isSafeInteger(splitIndex) && splitIndex <= MAX_SPLIT_LINE,
    "not-number",
    `A split line is a whole number up to ${MAX_SPLIT_LINE}: ${splitIndex}`,
  );
};

const splitAmountValue = (value: RuleValue, options: ActionOptions | null | undefined) => {
  if (Predicate.isNullish(value)) {
    return value;
  }
  assert(
    options?.method !== "fixed-amount" || Number.isSafeInteger(value),
    "not-number",
    `A split amount must be a whole number: ${JSON.stringify(value)}`,
  );
  assert(
    options?.method !== "fixed-percent" ||
      Number.isFinite(Predicate.isString(value) ? Number(value) : value),
    "not-number",
    `A split percent must be a number: ${JSON.stringify(value)}`,
  );
  return value;
};

const errorsOf = (object: RuleTransaction): string[] => {
  object._ruleErrors ??= [];
  return object._ruleErrors;
};

const numberOf = (result: FormulaResult): number =>
  Predicate.isNumber(result) ? result : leadingNumber(String(result));

export class Action {
  readonly field: string | null;
  readonly op: ActionOp;
  readonly options: ActionOptions | null | undefined;
  readonly type: FieldType | null;
  readonly value: RuleValue;
  private readonly template: Template | undefined;

  constructor(op: string, field: string | null, value: RuleValue, options?: ActionOptions | null) {
    assert(isActionOp(op), "internal", `Invalid action operation: ${op}`);
    checkSplitLine(options ?? {});
    const target = targetOf(op, field);
    this.template = op === "set" ? compiledTemplate(options) : undefined;
    if (field === "account") {
      assert(!isBlank(value), "no-null", `Field cannot be empty: ${field}`);
    }
    this.op = op;
    this.field = target.field;
    this.type = target.type;
    this.value = this.checked(value, options);
    this.options = options;
  }

  private checked(value: RuleValue, options: ActionOptions | null | undefined): RuleValue {
    const isComputed = this.template !== undefined || (options?.formula ?? "") !== "";
    if (this.op === "set" && !isComputed) {
      return plainValue(defined(this.field), this.type, value);
    }
    if (this.op === "link-schedule") {
      return plainValue("schedule", "id", value);
    }
    if (this.op === "prepend-notes" || this.op === "append-notes") {
      return plainValue("notes", "string", value);
    }
    return splitAmountValue(value, options);
  }

  exec(object: RuleTransaction): void {
    switch (this.op) {
      case "set": {
        this.set(object, defined(this.field));
        break;
      }
      case "set-split-amount": {
        this.setSplitAmount(object);
        break;
      }
      case "link-schedule": {
        setField(object, "schedule", this.value);
        break;
      }
      case "prepend-notes": {
        setField(
          object,
          "notes",
          isBlank(object.notes) ? this.value : `${String(this.value)}${object.notes}`,
        );
        break;
      }
      case "append-notes": {
        setField(
          object,
          "notes",
          isBlank(object.notes) ? this.value : `${object.notes}${String(this.value)}`,
        );
        break;
      }
      case "delete-transaction": {
        object.tombstone = 1;
        break;
      }
      default: {
        this.op satisfies never;
      }
    }
  }

  private set(object: RuleTransaction, field: string) {
    const formula = this.options?.formula ?? "";
    if (formula !== "") {
      this.setFromFormula(object, field, formula);
    } else if (this.template === undefined) {
      setField(object, field, this.value);
    } else {
      this.setFromTemplate(object, field, this.template);
    }
    if (field === "payee_name") {
      object.payee = "new";
    }
  }

  private setSplitAmount(object: RuleTransaction) {
    if (this.options?.method === "fixed-amount") {
      if (Predicate.isNotNullish(this.value)) {
        setField(object, "amount", this.value);
      }
    } else if (this.options?.method === "formula") {
      const errors = errorsOf(object);
      const formula = this.options.formula ?? "";
      if (formula === "") {
        errors.push("Formula method selected but no formula specified");
        return;
      }

      try {
        const result = executeFormula(formula, object);
        const number = numberOf(result);
        if (Number.isNaN(number)) {
          errors.push(
            `Formula for split amount must produce a numeric value. Got: ${JSON.stringify(result)}`,
          );
        } else {
          object.amount = countable(amountToInteger(number));
        }
      } catch (error) {
        errors.push(`Error executing formula for split amount: ${errorMessage(error)}`);
      }
    }
  }

  private setFromTemplate(object: RuleTransaction, field: string, template: Template) {
    try {
      const text = template({ ...object, today: currentDay() });
      setField(object, field, templatedValue(this.type, text));
    } catch (error) {
      errorsOf(object).push(`Error rendering the template for "${field}": ${errorMessage(error)}`);
    }
  }

  private setFromFormula(object: RuleTransaction, field: string, formula: string) {
    const errors = errorsOf(object);
    try {
      const result = executeFormula(formula, object);
      if (this.type === "number") {
        const number = numberOf(result);
        if (Number.isNaN(number)) {
          errors.push(
            `Formula for "${field}" must produce a numeric value. Got: ${JSON.stringify(result)}`,
          );
        } else {
          object[field] = countable(amountToInteger(number));
        }
      } else if (this.type === "date") {
        const day = validDate(String(result));
        if (day === null) {
          errors.push(
            `Formula for "${field}" must produce a valid date. Got: ${JSON.stringify(result)}`,
          );
        } else {
          object[field] = day;
        }
      } else if (this.type === "boolean") {
        object[field] = Predicate.isBoolean(result)
          ? result
          : String(result).toLowerCase() === "true";
      } else if (this.type === "string") {
        object[field] = String(result);
      }
    } catch (error) {
      errors.push(`Error executing formula for "${field}": ${errorMessage(error)}`);
    }
  }
}
