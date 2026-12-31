import type {
  AverageTarget,
  ByTarget,
  CopyTarget,
  PercentageTarget,
  ScheduleTarget,
  SimpleTarget,
  Target,
  TargetAdjustment,
  TargetCap,
} from "@reeve/contract/targets";
import { Match } from "effect";
import type { Html } from "effect/ui/html";
import {
  adjustmentForm,
  cadenceOf,
  FIRST_CAP,
  historyMonths,
  withCadence,
  withCapPeriod,
  withDirection,
  withHistory,
  withSize,
  withUnit,
} from "../changes.ts";
import type { CadenceUnit, Direction, FixedTarget } from "../changes.ts";
import { startOf } from "../draft.ts";
import type { EditorContext } from "../draft.ts";
import { fieldsAt, Switched } from "./controls.ts";
import type { FieldsAt, Option } from "./controls.ts";

const GRID = "grid gap-3 sm:grid-cols-2";

const FIELDS = "grid gap-3";

interface Fields<T, M> {
  readonly at: FieldsAt<M>;
  readonly context: EditorContext;
  readonly target: T;
  readonly onChange: (target: Target) => M;
}

const CAP_PERIODS: readonly Option<TargetCap["period"]>[] = [
  { value: "monthly", label: "A month" },
  { value: "weekly", label: "A week" },
  { value: "daily", label: "A day" },
];

interface CapOptions<M> {
  readonly at: FieldsAt<M>;
  readonly context: EditorContext;
  readonly label: string;
  readonly cap: TargetCap;
  readonly onChange: (cap: TargetCap) => M;
}

const capFields = <M>(h: Html.H<M>, { cap, context, label, onChange, at }: CapOptions<M>) => {
  const start = startOf(context);
  return h.div
    .key("cap")
    .class(FIELDS)
    .children(
      h.div.class(GRID).children(
        at.money(label, cap.amount, (amount) => onChange({ ...cap, amount })),
        at.pick("Per", CAP_PERIODS, cap.period, (period) =>
          onChange(withCapPeriod(cap, period, start)),
        ),
      ),
      cap.period === "weekly"
        ? at.day("Weeks start on", cap.start ?? start, (day) => onChange({ ...cap, start: day }))
        : null,
      Switched(h, {
        label: "Keep anything above this",
        description: "Otherwise, money above it goes back to To Budget.",
        checked: cap.hold,
        onChange: (hold) => onChange({ ...cap, hold }),
      }),
    );
};

const optionalCap = <M>(
  h: Html.H<M>,
  {
    cap,
    context,
    onChange,
    at,
  }: {
    readonly at: FieldsAt<M>;
    readonly context: EditorContext;
    readonly cap: TargetCap | null;
    readonly onChange: (cap: TargetCap | null) => M;
  },
) =>
  h.div
    .key("optional-cap")
    .class(FIELDS)
    .children(
      Switched(h, {
        label: "Stop when the balance reaches an amount",
        checked: cap !== null,
        onChange: (on) => onChange(on ? FIRST_CAP : null),
      }),
      cap === null
        ? null
        : capFields(h, { at, context, cap, label: "Stop at a balance of", onChange }),
    );

const UNITS: readonly Option<CadenceUnit>[] = [
  { value: "month", label: "Months" },
  { value: "week", label: "Weeks" },
  { value: "day", label: "Days" },
  { value: "year", label: "Years" },
];

const fixedFields = <M>(
  h: Html.H<M>,
  { context, onChange, at, target }: Fields<FixedTarget, M>,
) => {
  const { amount, every, unit } = cadenceOf(target);
  const start = startOf(context);
  return h.div.class(FIELDS).children(
    at.money("Amount", amount, (cents) => onChange(withCadence(target, { amount: cents }, start))),
    h.div.class(GRID).children(
      at.count("Every", every, (count) => onChange(withCadence(target, { every: count }, start))),
      at.pick("Repeats in", UNITS, unit, (next) =>
        onChange(withCadence(target, { unit: next }, start)),
      ),
    ),
    target.type === "periodic"
      ? at.day("Starting on", target.starting, (starting) => onChange({ ...target, starting }))
      : null,
    optionalCap(h, {
      at,
      context,
      cap: target.cap,
      onChange: (cap) => onChange({ ...target, cap }),
    }),
  );
};

const topUpFields = <M>(
  h: Html.H<M>,
  cap: TargetCap,
  { context, onChange, at, target }: Fields<SimpleTarget, M>,
) =>
  capFields(h, {
    at,
    context,
    cap,
    label: "Keep it topped up to",
    onChange: (next) => onChange({ ...target, cap: next }),
  });

const REPEATS: readonly Option<"once" | "month" | "year">[] = [
  { value: "once", label: "Just once" },
  { value: "year", label: "Yearly" },
  { value: "month", label: "Monthly" },
];

const saveByFields = <M>(h: Html.H<M>, { onChange, at, target }: Fields<ByTarget, M>) => {
  const { repeat, spendFrom } = target;
  return h.div.class(FIELDS).children(
    h.div.class(GRID).children(
      at.money("How much", target.amount, (amount) => onChange({ ...target, amount })),
      at.month("Needed by", target.month, (month) => onChange({ ...target, month })),
    ),
    h.div.class(GRID).children(
      at.pick("Repeats", REPEATS, repeat?.unit ?? "once", (next) =>
        onChange({
          ...target,
          repeat: next === "once" ? null : { unit: next, every: repeat?.every ?? 1 },
        }),
      ),
      repeat === null
        ? null
        : at.count(repeat.unit === "year" ? "Years apart" : "Months apart", repeat.every, (every) =>
            onChange({ ...target, repeat: { ...repeat, every } }),
          ),
    ),
    Switched(h, {
      label: "I'll start spending it before then",
      description: "For a holiday or a bill paid in parts: saving and spending overlap.",
      checked: spendFrom !== null,
      onChange: (on) => onChange({ ...target, spendFrom: on ? target.month : null }),
    }),
    spendFrom === null
      ? null
      : at.month("Spending starts in", spendFrom, (month) =>
          onChange({ ...target, spendFrom: month }),
        ),
  );
};

const DIRECTIONS: readonly Option<Direction>[] = [
  { value: "none", label: "No change" },
  { value: "up", label: "Add a bit" },
  { value: "down", label: "Take a bit off" },
];

const ADJUSTED_BY: readonly Option<TargetAdjustment["unit"]>[] = [
  { value: "percent", label: "A percent" },
  { value: "fixed", label: "An amount" },
];

const adjustmentFields = <M>(
  h: Html.H<M>,
  {
    adjustment,
    onChange,
    at,
  }: {
    readonly at: FieldsAt<M>;
    readonly adjustment: TargetAdjustment | null;
    readonly onChange: (adjustment: TargetAdjustment | null) => M;
  },
) => {
  const form = adjustmentForm(adjustment);
  const isPercent = form.unit === "percent";
  return h.div
    .key("adjustment")
    .class(FIELDS)
    .children(
      at.pick("Change the amount", DIRECTIONS, form.direction, (direction) =>
        onChange(withDirection(form, direction)),
      ),
      form.direction === "none"
        ? null
        : h.div.class(GRID).children(
            at.pick("By", ADJUSTED_BY, form.unit, (unit) => onChange(withUnit(form, unit))),
            at[isPercent ? "percent" : "money"](
              isPercent ? "Percent" : "Amount",
              form.size,
              (size) => onChange(withSize(form, size)),
            ),
          ),
    );
};

const scheduleFields = <M>(
  h: Html.H<M>,
  { context, onChange, at, target }: Fields<ScheduleTarget, M>,
) => {
  const bills = context.schedules.flatMap(({ completed, name }) =>
    completed && name !== target.schedule ? [] : [{ value: name, label: name }],
  );
  return h.div.class(FIELDS).children(
    bills.length === 0
      ? h.p
          .class("text-sm text-muted-foreground")
          .children("You have no schedules yet. Add your bills on the Schedules page first.")
      : at.pick("Which bill", bills, target.schedule === "" ? null : target.schedule, (schedule) =>
          onChange({ ...target, schedule }),
        ),
    at.cards(
      "How to budget it",
      target.full ? "full" : "spread",
      [
        { value: "spread", label: "Save a bit each month until it's due" },
        { value: "full", label: "Budget the whole bill in the month it's due" },
      ],
      (next) => onChange({ ...target, full: next === "full" }),
    ),
    adjustmentFields(h, {
      at,
      adjustment: target.adjustment,
      onChange: (adjustment) => onChange({ ...target, adjustment }),
    }),
  );
};

const percentageFields = <M>(
  h: Html.H<M>,
  { context, onChange, at, target }: Fields<PercentageTarget, M>,
) => {
  const known: readonly Option<string>[] = [
    { value: "all income", label: "All income" },
    { value: "available funds", label: "Money available to budget" },
    ...context.incomes.map(({ id, name }) => ({
      value: id,
      label: name,
      group: "Income categories",
    })),
  ];
  const sources = known.some(({ value }) => value === target.of)
    ? known
    : [...known, { value: target.of, label: target.of }];
  return h.div.class(FIELDS).children(
    h.div.class(GRID).children(
      at.percent("Percent", target.percent, (percent) => onChange({ ...target, percent })),
      at.pick("Of", sources, target.of, (of) => onChange({ ...target, of })),
    ),
    Switched(h, {
      label: "Use last month's income",
      description: "So you budget money you already have.",
      checked: target.previous,
      onChange: (previous) => onChange({ ...target, previous }),
    }),
  );
};

const historyFields = <M>(
  h: Html.H<M>,
  { onChange, at, target }: Fields<AverageTarget | CopyTarget, M>,
) => {
  const months = historyMonths(target);
  return at.cards(
    "Based on",
    target.type,
    [
      {
        value: "average",
        label: "What I spent on average",
        content:
          target.type === "average"
            ? h.div.class("contents").children(
                at.count("Over the last how many months", months, (count) =>
                  onChange({ ...target, months: count }),
                ),
                adjustmentFields(h, {
                  at,
                  adjustment: target.adjustment,
                  onChange: (adjustment) => onChange({ ...target, adjustment }),
                }),
              )
            : null,
      },
      {
        value: "copy",
        label: "What I budgeted before",
        content:
          target.type === "copy"
            ? at.count("How many months ago", months, (monthsAgo) =>
                onChange({ ...target, monthsAgo }),
              )
            : null,
      },
    ],
    (type) => onChange(withHistory(target, type)),
  );
};

export const TargetFields = <M>(
  h: Html.H<M>,
  scope: string,
  given: Omit<Fields<Target, M>, "at">,
) => {
  const fields = { ...given, at: fieldsAt(h, scope) };
  const { context, onChange, at } = fields;
  return Match.value(fields.target).pipe(
    Match.discriminatorsExhaustive("type")({
      simple: (target) =>
        target.monthly === null && target.cap !== null
          ? topUpFields(h, target.cap, { ...fields, target })
          : fixedFields(h, { ...fields, target }),
      periodic: (target) => fixedFields(h, { ...fields, target }),
      by: (target) => saveByFields(h, { ...fields, target }),
      goal: (target) =>
        at.money("Balance to reach", target.amount, (amount) => onChange({ ...target, amount }), {
          description: "Nothing is budgeted for you. The balance turns green once it gets there.",
        }),
      schedule: (target) => scheduleFields(h, { ...fields, target }),
      percentage: (target) => percentageFields(h, { ...fields, target }),
      average: (target) => historyFields(h, { ...fields, target }),
      copy: (target) => historyFields(h, { ...fields, target }),
      remainder: (target) =>
        h.div.class(FIELDS).children(
          at.count("Share", target.weight, (weight) => onChange({ ...target, weight }), {
            description:
              "When several categories take what is left, a bigger share gets more of it.",
          }),
          optionalCap(h, {
            at,
            context,
            cap: target.cap,
            onChange: (cap) => onChange({ ...target, cap }),
          }),
        ),
    }),
  );
};
