import type { Schedule, ScheduleAmount } from "@reeve/contract/catalog";
import { Recurrence } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { keyed } from "#components/keyed-rows";
import { amountIsOutflow, timesPerYear } from "./schedules.ts";

const { frequency: FrequencySchema, start: DaySchema } = Recurrence.fields;

export const PatternSchema = Schema.Struct({
  type: Schema.Literals(["day", "MO", "TU", "WE", "TH", "FR", "SA", "SU"]),
  value: Schema.Int,
});

export type Pattern = typeof PatternSchema.Type;

const WeekendSchema = Schema.Literals(["stay", "before", "after"]);

export const ScheduleDraftSchema = Schema.Struct({
  payee: Schema.optionalKey(Schema.NullOr(Schema.String)),
  account: Schema.optionalKey(Schema.String),
  amount: Schema.optionalKey(Schema.Int),
  amountOp: Schema.optionalKey(Schema.Literals(["is", "isapprox"])),
  date: Schema.optionalKey(DaySchema),
  dateOp: Schema.optionalKey(Schema.Literals(["is", "isapprox"])),
  frequency: Schema.optionalKey(FrequencySchema),
  interval: Schema.optionalKey(Schema.Int),
  patterns: Schema.optionalKey(Schema.Array(PatternSchema)),
});

export type ScheduleDraft = typeof ScheduleDraftSchema.Type;

export const ScheduleFieldsSchema = Schema.Struct({
  name: Schema.String,
  payee: Schema.String,
  account: Schema.NullOr(Schema.String),
  amountText: Schema.String,
  amountToText: Schema.String,
  outflow: Schema.Boolean,
  amountOp: Schema.Literals(["is", "isapprox", "isbetween"]),
  category: Schema.NullOr(Schema.String),
  notes: Schema.String,
  date: Schema.String,
  dateOp: Schema.Literals(["is", "isapprox"]),
  repeats: Schema.Boolean,
  frequency: FrequencySchema,
  interval: Schema.String,
  patterns: Schema.Array(Schema.Struct({ id: Schema.Finite, value: PatternSchema })),
  weekend: WeekendSchema,
  endMode: Schema.Literals(["never", "after_n_occurrences", "on_date"]),
  endOccurrences: Schema.String,
  endDate: Schema.String,
  posts: Schema.Boolean,
});

export type ScheduleFields = typeof ScheduleFieldsSchema.Type;

interface Opening {
  readonly schedule: Schedule | null;
  readonly draft: ScheduleDraft;
  readonly today: string;
  readonly format: (amount: number) => string;
}

const isDay = Schema.is(Schema.String);

const endsOf = (amount: ScheduleAmount) =>
  amount.op === "isbetween"
    ? { first: amount.value.num1, second: amount.value.num2 }
    : { first: amount.value, second: amount.value };

const amountFields = (amount: ScheduleAmount, format: Opening["format"]) => {
  const { first, second } = endsOf(amount);

  return {
    amountText: format(Math.abs(first)),
    amountToText: format(Math.abs(second)),
    outflow: amountIsOutflow(amount),
    amountOp: amount.op,
  };
};

const NOTHING = { op: "is", value: 0 } as const;

const recurringFields = ({
  endDate = "",
  endMode = "never",
  endOccurrences = 12,
  frequency,
  interval,
  patterns = [],
  skipWeekend = false,
  weekendSolveMode = "after",
}: Omit<Recurrence, "start">) => ({
  frequency,
  interval: String(interval),
  patterns: keyed(patterns),
  weekend: skipWeekend ? weekendSolveMode : ("stay" as const),
  endMode,
  endOccurrences: String(endOccurrences),
  endDate,
});

const MONTHLY = { frequency: "monthly", interval: 1 } as const;

const fieldsOfDraft = ({ draft, format, today }: Omit<Opening, "schedule">): ScheduleFields => ({
  name: "",
  payee: draft.payee ?? "",
  account: draft.account ?? null,
  ...amountFields({ op: draft.amountOp ?? "is", value: draft.amount ?? 0 }, format),
  category: null,
  notes: "",
  date: draft.date ?? today,
  dateOp: draft.dateOp ?? "isapprox",
  repeats: true,
  ...recurringFields({
    frequency: draft.frequency ?? MONTHLY.frequency,
    interval: draft.interval ?? MONTHLY.interval,
    patterns: draft.patterns ?? [],
  }),
  posts: false,
});

const fieldsOfSchedule = (schedule: Schedule, format: Opening["format"]): ScheduleFields => ({
  name: schedule.name ?? "",
  payee: schedule.payee ?? "",
  account: schedule.accountId,
  ...amountFields(schedule.amount ?? NOTHING, format),
  category: schedule.categoryId,
  notes: schedule.notes ?? "",
  date: isDay(schedule.date) ? schedule.date : schedule.date.start,
  dateOp: schedule.dateOp,
  repeats: !isDay(schedule.date),
  ...recurringFields(isDay(schedule.date) ? MONTHLY : schedule.date),
  posts: schedule.postsTransaction,
});

export const openedFields = ({ schedule, ...opening }: Opening): ScheduleFields =>
  schedule === null ? fieldsOfDraft(opening) : fieldsOfSchedule(schedule, opening.format);

type Parse = (text: string) => number | null;

const wholeNumber = (text: string) => Math.max(1, Math.round(Number(text)) || 1);

export const intervalOf = ({ interval }: Pick<ScheduleFields, "interval">) => wholeNumber(interval);

export const magnitudesOf = (
  { amountOp, amountText, amountToText }: ScheduleFields,
  parse: Parse,
) => {
  const magnitude = parse(amountText);

  return { magnitude, magnitudeTo: amountOp === "isbetween" ? parse(amountToText) : magnitude };
};

export const patternsOf = ({ frequency, patterns }: ScheduleFields): readonly Pattern[] =>
  frequency === "monthly" ? patterns.map(({ value }) => value) : [];

const weekendFields = ({ weekend }: ScheduleFields) =>
  weekend === "stay" ? { skipWeekend: false } : { skipWeekend: true, weekendSolveMode: weekend };

const endFields = ({ endDate, endMode, endOccurrences }: ScheduleFields) => {
  if (endMode === "after_n_occurrences") {
    return { endMode, endOccurrences: wholeNumber(endOccurrences) };
  }

  return endMode === "on_date" && endDate !== "" ? { endMode, endDate } : { endMode };
};

const recurs = (fields: ScheduleFields) => ({
  interval: intervalOf(fields),
  patterns: patternsOf(fields),
  ...weekendFields(fields),
});

export const refusalOf = (fields: ScheduleFields, parse: Parse): string | null => {
  const { magnitude, magnitudeTo } = magnitudesOf(fields, parse);

  if (magnitude === null || magnitudeTo === null) {
    return "The amount is not a number.";
  }

  if (fields.date === "") {
    return "The schedule needs a date.";
  }

  return fields.repeats && fields.endMode === "on_date" && fields.endDate === ""
    ? "The schedule needs the day it ends."
    : null;
};

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

export const saveBody = (fields: ScheduleFields, parse: Parse) => {
  const { magnitude, magnitudeTo } = magnitudesOf(fields, parse);

  if (magnitude === null || magnitudeTo === null) {
    return null;
  }

  const sign = fields.outflow ? -1 : 1;
  const amount = { amount: sign * magnitude, amountOp: fields.amountOp };

  return {
    name: orNull(fields.name),
    payee: orNull(fields.payee),
    account: fields.account,
    ...(fields.amountOp === "isbetween" ? { ...amount, amountTo: sign * magnitudeTo } : amount),
    date: fields.date,
    dateOp: fields.dateOp,
    frequency: fields.repeats ? fields.frequency : null,
    ...recurs(fields),
    ...endFields(fields),
    postsTransaction: fields.posts,
    category: fields.category,
    notes: orNull(fields.notes),
  };
};

const PREVIEWED_DATES = 5;

export const previewOf = (fields: ScheduleFields) => {
  if (!fields.repeats || fields.date === "") {
    return null;
  }

  const recurring = {
    start: fields.date,
    frequency: fields.frequency,
    ...recurs(fields),
    count: PREVIEWED_DATES,
  };

  return fields.endMode === "on_date" && fields.endDate === ""
    ? recurring
    : { ...recurring, ...endFields(fields) };
};

export const monthlyCost = (fields: ScheduleFields, parse: Parse): number | null => {
  const { magnitude, magnitudeTo } = magnitudesOf(fields, parse);

  if (
    fields.frequency === "monthly" ||
    fields.date === "" ||
    magnitude === null ||
    magnitudeTo === null
  ) {
    return null;
  }

  const middle = Math.round((magnitude + magnitudeTo) / 2);

  const times = timesPerYear({
    frequency: fields.frequency,
    interval: intervalOf(fields),
    start: fields.date,
  });

  return Math.round((middle * times) / 12);
};

export const ordinal = (value: number): string => {
  const tens = value % 100;
  const teens = tens >= 11 && tens <= 13;

  return `${value}${teens ? "th" : (["th", "st", "nd", "rd"][value % 10] ?? "th")}`;
};

const WEEKS_IN_MONTH = 5;

export const withDayType = ({ value }: Pattern, type: Pattern["type"]): Pattern => ({
  type,
  value: type !== "day" && value > WEEKS_IN_MONTH ? 1 : value,
});
