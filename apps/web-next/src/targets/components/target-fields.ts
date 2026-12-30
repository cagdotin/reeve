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
import { ChoiceCards, Entered, Numbered, Picked, Switched } from "./controls.ts";
import type { Option } from "./controls.ts";

const GRID = "grid gap-3 sm:grid-cols-2";

const FIELDS = "grid gap-3";

interface Fields<T, M> {
  readonly scope: string;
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
  readonly scope: string;
  readonly context: EditorContext;
  readonly label: string;
  readonly cap: TargetCap;
  readonly onChange: (cap: TargetCap) => M;
}

const capFields = <M>(h: Html.H<M>, { cap, context, label, onChange, scope }: CapOptions<M>) => {
  const start = startOf(context);

  return h.div
    .key("cap")
    .class(FIELDS)
    .children(
      h.div.class(GRID).children(
        Numbered(h, {
          scope,
          kind: "money",
          label,
          value: cap.amount,
          onChange: (amount) => onChange({ ...cap, amount }),
        }),
        Picked(h, {
          scope,
          label: "Per",
          items: CAP_PERIODS,
          value: cap.period,
          onChange: (period) => onChange(withCapPeriod(cap, period, start)),
        }),
      ),
      cap.period === "weekly"
        ? Entered(h, {
            scope,
            kind: "day",
            label: "Weeks start on",
            value: cap.start ?? start,
            onChange: (day) => onChange({ ...cap, start: day }),
          })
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
    scope,
  }: {
    readonly scope: string;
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
        : capFields(h, { scope, context, cap, label: "Stop at a balance of", onChange }),
    );

const UNITS: readonly Option<CadenceUnit>[] = [
  { value: "month", label: "Months" },
  { value: "week", label: "Weeks" },
  { value: "day", label: "Days" },
  { value: "year", label: "Years" },
];

const fixedFields = <M>(
  h: Html.H<M>,
  { context, onChange, scope, target }: Fields<FixedTarget, M>,
) => {
  const { amount, every, unit } = cadenceOf(target);
  const start = startOf(context);

  return h.div.class(FIELDS).children(
    Numbered(h, {
      scope,
      kind: "money",
      label: "Amount",
      value: amount,
      onChange: (cents) => onChange(withCadence(target, { amount: cents }, start)),
    }),
    h.div.class(GRID).children(
      Numbered(h, {
        scope,
        kind: "count",
        label: "Every",
        value: every,
        onChange: (count) => onChange(withCadence(target, { every: count }, start)),
      }),
      Picked(h, {
        scope,
        label: "Repeats in",
        items: UNITS,
        value: unit,
        onChange: (next) => onChange(withCadence(target, { unit: next }, start)),
      }),
    ),
    target.type === "periodic"
      ? Entered(h, {
          scope,
          kind: "day",
          label: "Starting on",
          value: target.starting,
          onChange: (starting) => onChange({ ...target, starting }),
        })
      : null,
    optionalCap(h, {
      scope,
      context,
      cap: target.cap,
      onChange: (cap) => onChange({ ...target, cap }),
    }),
  );
};

const topUpFields = <M>(
  h: Html.H<M>,
  cap: TargetCap,
  { context, onChange, scope, target }: Fields<SimpleTarget, M>,
) =>
  capFields(h, {
    scope,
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

const saveByFields = <M>(h: Html.H<M>, { onChange, scope, target }: Fields<ByTarget, M>) => {
  const { repeat, spendFrom } = target;

  return h.div.class(FIELDS).children(
    h.div.class(GRID).children(
      Numbered(h, {
        scope,
        kind: "money",
        label: "How much",
        value: target.amount,
        onChange: (amount) => onChange({ ...target, amount }),
      }),
      Entered(h, {
        scope,
        kind: "month",
        label: "Needed by",
        value: target.month,
        onChange: (month) => onChange({ ...target, month }),
      }),
    ),
    h.div.class(GRID).children(
      Picked(h, {
        scope,
        label: "Repeats",
        items: REPEATS,
        value: repeat?.unit ?? "once",
        onChange: (next) =>
          onChange({
            ...target,
            repeat: next === "once" ? null : { unit: next, every: repeat?.every ?? 1 },
          }),
      }),
      repeat === null
        ? null
        : Numbered(h, {
            scope,
            kind: "count",
            label: repeat.unit === "year" ? "Years apart" : "Months apart",
            value: repeat.every,
            onChange: (every) => onChange({ ...target, repeat: { ...repeat, every } }),
          }),
    ),
    Switched(h, {
      label: "I'll start spending it before then",
      description: "For a holiday or a bill paid in parts: saving and spending overlap.",
      checked: spendFrom !== null,
      onChange: (on) => onChange({ ...target, spendFrom: on ? target.month : null }),
    }),
    spendFrom === null
      ? null
      : Entered(h, {
          scope,
          kind: "month",
          label: "Spending starts in",
          value: spendFrom,
          onChange: (month) => onChange({ ...target, spendFrom: month }),
        }),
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
    scope,
  }: {
    readonly scope: string;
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
      Picked(h, {
        scope,
        label: "Change the amount",
        items: DIRECTIONS,
        value: form.direction,
        onChange: (direction) => onChange(withDirection(form, direction)),
      }),
      form.direction === "none"
        ? null
        : h.div.class(GRID).children(
            Picked(h, {
              scope,
              label: "By",
              items: ADJUSTED_BY,
              value: form.unit,
              onChange: (unit) => onChange(withUnit(form, unit)),
            }),
            Numbered(h, {
              scope,
              kind: isPercent ? "percent" : "money",
              label: isPercent ? "Percent" : "Amount",
              value: form.size,
              onChange: (size) => onChange(withSize(form, size)),
            }),
          ),
    );
};

const scheduleFields = <M>(
  h: Html.H<M>,
  { context, onChange, scope, target }: Fields<ScheduleTarget, M>,
) => {
  const bills = context.schedules.flatMap(({ completed, name }) =>
    completed && name !== target.schedule ? [] : [{ value: name, label: name }],
  );

  return h.div.class(FIELDS).children(
    bills.length === 0
      ? h.p
          .class("text-sm text-muted-foreground")
          .children("You have no schedules yet. Add your bills on the Schedules page first.")
      : Picked(h, {
          scope,
          label: "Which bill",
          items: bills,
          value: target.schedule === "" ? null : target.schedule,
          onChange: (schedule) => onChange({ ...target, schedule }),
        }),
    ChoiceCards(h, {
      scope,
      label: "How to budget it",
      value: target.full ? "full" : "spread",
      options: [
        { value: "spread", label: "Save a bit each month until it's due" },
        { value: "full", label: "Budget the whole bill in the month it's due" },
      ],
      onChange: (next) => onChange({ ...target, full: next === "full" }),
    }),
    adjustmentFields(h, {
      scope,
      adjustment: target.adjustment,
      onChange: (adjustment) => onChange({ ...target, adjustment }),
    }),
  );
};

const percentageFields = <M>(
  h: Html.H<M>,
  { context, onChange, scope, target }: Fields<PercentageTarget, M>,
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
      Numbered(h, {
        scope,
        kind: "percent",
        label: "Percent",
        value: target.percent,
        onChange: (percent) => onChange({ ...target, percent }),
      }),
      Picked(h, {
        scope,
        label: "Of",
        items: sources,
        value: target.of,
        onChange: (of) => onChange({ ...target, of }),
      }),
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
  { onChange, scope, target }: Fields<AverageTarget | CopyTarget, M>,
) => {
  const months = historyMonths(target);

  return ChoiceCards(h, {
    scope,
    label: "Based on",
    value: target.type,
    onChange: (type) => onChange(withHistory(target, type)),
    options: [
      {
        value: "average",
        label: "What I spent on average",
        content:
          target.type === "average"
            ? h.div.class("contents").children(
                Numbered(h, {
                  scope,
                  kind: "count",
                  label: "Over the last how many months",
                  value: months,
                  onChange: (count) => onChange({ ...target, months: count }),
                }),
                adjustmentFields(h, {
                  scope,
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
            ? Numbered(h, {
                scope,
                kind: "count",
                label: "How many months ago",
                value: months,
                onChange: (monthsAgo) => onChange({ ...target, monthsAgo }),
              })
            : null,
      },
    ],
  });
};

export const TargetFields = <M>(h: Html.H<M>, fields: Fields<Target, M>) => {
  const { context, onChange, scope } = fields;

  return Match.value(fields.target).pipe(
    Match.discriminatorsExhaustive("type")({
      simple: (target) =>
        target.monthly === null && target.cap !== null
          ? topUpFields(h, target.cap, { ...fields, target })
          : fixedFields(h, { ...fields, target }),
      periodic: (target) => fixedFields(h, { ...fields, target }),
      by: (target) => saveByFields(h, { ...fields, target }),
      goal: (target) =>
        Numbered(h, {
          scope,
          kind: "money",
          label: "Balance to reach",
          value: target.amount,
          description: "Nothing is budgeted for you. The balance turns green once it gets there.",
          onChange: (amount) => onChange({ ...target, amount }),
        }),
      schedule: (target) => scheduleFields(h, { ...fields, target }),
      percentage: (target) => percentageFields(h, { ...fields, target }),
      average: (target) => historyFields(h, { ...fields, target }),
      copy: (target) => historyFields(h, { ...fields, target }),
      remainder: (target) =>
        h.div.class(FIELDS).children(
          Numbered(h, {
            scope,
            kind: "count",
            label: "Share",
            value: target.weight,
            description:
              "When several categories take what is left, a bigger share gets more of it.",
            onChange: (weight) => onChange({ ...target, weight }),
          }),
          optionalCap(h, {
            scope,
            context,
            cap: target.cap,
            onChange: (cap) => onChange({ ...target, cap }),
          }),
        ),
    }),
  );
};
