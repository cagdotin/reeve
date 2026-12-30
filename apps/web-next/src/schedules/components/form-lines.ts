import type { Account, CategoryGroup } from "@reeve/contract";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, X } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { ChoicePicker } from "@reeve/ui-next/picker";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { added, changed, without } from "#components/keyed-rows";
import { categoryChoices } from "#rules/choices";
import { intervalOf, magnitudesOf, ordinal, withDayType } from "../form.ts";
import type { Pattern, ScheduleFields } from "../form.ts";

type Changes = Partial<ScheduleFields>;

export interface LineOptions<M> {
  readonly fields: ScheduleFields;
  readonly parse: (text: string) => number | null;
  readonly onChange: (changes: Changes) => M;
}

const FREQUENCIES = [
  { value: "daily", label: "days", one: "day" },
  { value: "weekly", label: "weeks", one: "week" },
  { value: "monthly", label: "months", one: "month" },
  { value: "yearly", label: "years", one: "year" },
] as const;

const AMOUNT_OPS = [
  { value: "is", label: "exactly" },
  { value: "isapprox", label: "about" },
  { value: "isbetween", label: "between" },
] as const;

const DAY_TYPES = [
  { value: "day", label: "day of the month" },
  { value: "MO", label: "Monday" },
  { value: "TU", label: "Tuesday" },
  { value: "WE", label: "Wednesday" },
  { value: "TH", label: "Thursday" },
  { value: "FR", label: "Friday" },
  { value: "SA", label: "Saturday" },
  { value: "SU", label: "Sunday" },
] as const;

const countedTo = (last: number) => [
  ...Array.from({ length: last }, (_, index) => ({
    value: String(index + 1),
    label: ordinal(index + 1),
  })),
  { value: "-1", label: "last" },
];

const DAY_VALUES = countedTo(31);

const WEEK_VALUES = countedTo(5);

const WEEKENDS = [
  { value: "stay", label: "stays where it falls" },
  { value: "before", label: "moves to the Friday before" },
  { value: "after", label: "moves to the Monday after" },
] as const;

const END_MODES = [
  { value: "never", label: "never" },
  { value: "after_n_occurrences", label: "after" },
  { value: "on_date", label: "on" },
] as const;

const DATE_OPS = [
  { value: "isapprox", label: "within two days" },
  { value: "is", label: "on the day" },
] as const;

const REPEATS = [
  { value: "once", label: "Once, on" },
  { value: "repeats", label: "Every" },
] as const;

const DIRECTIONS = [
  { value: "out", label: "Pay" },
  { value: "in", label: "Receive" },
] as const;

const NO_ACCOUNT = "none";

const Line = <M, C extends View.Children<M>>(h: Html.H<M>, children: C) =>
  h.div.class("flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm").children(...children);

const Word = <M>(h: Html.H<M>, word: string) =>
  h.span.class("text-muted-foreground").children(word);

interface PickOptions<M, T extends string> {
  readonly key?: string;
  readonly label: string;
  readonly items: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly class?: string;
  readonly onPick: (value: T) => M;
}

const Pick = <M, T extends string>(h: Html.H<M>, options: PickOptions<M, T>) =>
  ChoiceSelect(h, {
    key: options.key ?? options.label,
    props: {
      items: options.items.map(({ label, value }) => ({ value, label })),
      label: options.label,
      value: options.value,
      class: cn("w-auto", options.class ?? "min-w-0"),
    },
    onEmit: {
      Picked: ({ value }) => {
        const picked = options.items.find((item) => item.value === value);

        return picked === undefined ? undefined : options.onPick(picked.value);
      },
    },
  });

const ClearButton = <M>(h: Html.H<M>, label: string, onClick: M) =>
  Button(h, { size: "icon", variant: "ghost" })
    .attr("aria-label", label)
    .on("click", onClick)
    .children(Icon(h, X));

export const AmountLine = <M>(h: Html.H<M>, { fields, onChange, parse }: LineOptions<M>) => {
  const { magnitude, magnitudeTo } = magnitudesOf(fields, parse);
  const ranged = fields.amountOp === "isbetween";

  return Line(h, [
    Pick(h, {
      label: "Direction",
      items: DIRECTIONS,
      value: fields.outflow ? "out" : "in",
      onPick: (direction) => onChange({ outflow: direction === "out" }),
    }),
    Pick(h, {
      label: "Amount type",
      items: AMOUNT_OPS,
      value: fields.amountOp,
      onPick: (amountOp) => onChange({ amountOp }),
    }),
    TextInput(h, {
      label: "Amount",
      inputMode: "decimal",
      class: "w-24 tabular-nums",
      invalid: magnitude === null,
      value: fields.amountText,
      onUpdate: (amountText) => onChange({ amountText }),
    }),
    ranged ? Word(h, "and") : null,
    ranged
      ? TextInput(h, {
          label: "Amount to",
          inputMode: "decimal",
          class: "w-24 tabular-nums",
          invalid: magnitudeTo === null,
          value: fields.amountToText,
          onUpdate: (amountToText) => onChange({ amountToText }),
        })
      : null,
    Word(h, fields.outflow ? "to" : "from"),
    TextInput(h, {
      label: "Payee",
      placeholder: "payee",
      class: "min-w-32 flex-1",
      value: fields.payee,
      onUpdate: (payee) => onChange({ payee }),
    }),
  ]);
};

export interface AccountLineOptions<M> extends Omit<LineOptions<M>, "parse"> {
  readonly accounts: readonly Account[];
  readonly groups: readonly CategoryGroup[];
}

export const AccountLine = <M>(
  h: Html.H<M>,
  { accounts, fields, groups, onChange }: AccountLineOptions<M>,
) =>
  Line(h, [
    Word(h, fields.outflow ? "from" : "into"),
    Pick(h, {
      label: "Account",
      class: "min-w-36",
      items: [
        { value: NO_ACCOUNT, label: "no account yet" },
        ...accounts.map(({ id, name }) => ({ value: id, label: name })),
      ],
      value: fields.account ?? NO_ACCOUNT,
      onPick: (account) => onChange({ account: account === NO_ACCOUNT ? null : account }),
    }),
    Word(h, "as"),
    h.div.class("w-44").children(
      ChoicePicker(h, {
        key: "category",
        props: {
          label: "Category",
          placeholder: "no category",
          items: categoryChoices(groups),
          value: fields.category,
        },
        onEmit: { Picked: ({ value: category }) => onChange({ category }) },
      }),
    ),
    fields.category === null
      ? null
      : ClearButton(h, "Clear category", onChange({ category: null })),
  ]);

export const RepeatLine = <M>(
  h: Html.H<M>,
  { fields, onChange }: Omit<LineOptions<M>, "parse">,
) => {
  const single = intervalOf(fields) === 1;

  return Line(h, [
    Pick(h, {
      label: "Repeats",
      items: REPEATS,
      value: fields.repeats ? "repeats" : "once",
      onPick: (repeats) => onChange({ repeats: repeats === "repeats" }),
    }),
    fields.repeats
      ? TextInput(h, {
          label: "Interval",
          inputMode: "numeric",
          class: "w-12 text-center tabular-nums",
          value: fields.interval,
          onUpdate: (interval) => onChange({ interval }),
        })
      : null,
    fields.repeats
      ? Pick(h, {
          label: "Frequency",
          items: FREQUENCIES.map(({ label, one, value }) => ({
            value,
            label: single ? one : label,
          })),
          value: fields.frequency,
          onPick: (frequency) => onChange({ frequency }),
        })
      : null,
    fields.repeats ? Word(h, "from") : null,
    TextInput(h, {
      label: fields.repeats ? "Starting" : "Date",
      type: "date",
      class: "w-40",
      invalid: fields.date === "",
      value: fields.date,
      onUpdate: (date) => onChange({ date }),
    }),
  ]);
};

const PatternRow = <M>(
  h: Html.H<M>,
  options: {
    readonly id: number;
    readonly pattern: Pattern;
    readonly onChange: (pattern: Pattern) => M;
    readonly onRemove: M;
  },
) => {
  const { id, onChange, onRemove, pattern } = options;

  return h.div
    .key(String(id))
    .class("flex flex-wrap items-center gap-2")
    .children(
      Word(h, "the"),
      Pick(h, {
        key: `which-${id}`,
        label: "Which",
        items: pattern.type === "day" ? DAY_VALUES : WEEK_VALUES,
        value: String(pattern.value),
        onPick: (value) => onChange({ ...pattern, value: Number(value) }),
      }),
      Pick(h, {
        key: `kind-${id}`,
        label: "Kind of day",
        items: DAY_TYPES,
        value: pattern.type,
        onPick: (type) => onChange(withDayType(pattern, type)),
      }),
      ClearButton(h, "Remove day", onRemove),
    );
};

export const PatternList = <M>(
  h: Html.H<M>,
  { fields: { patterns }, onChange }: Omit<LineOptions<M>, "parse">,
) =>
  h.div.class("grid gap-1.5 text-sm").children(
    patterns.map(({ id, value }) =>
      PatternRow(h, {
        id,
        pattern: value,
        onChange: (pattern) => onChange({ patterns: changed(patterns, id, pattern) }),
        onRemove: onChange({ patterns: without(patterns, id) }),
      }),
    ),
    h.div.children(
      Button(h, { variant: "ghost" })
        .on("click", onChange({ patterns: added(patterns, { type: "day", value: 1 }) }))
        .children(Icon(h, Plus), patterns.length === 0 ? "On specific days" : "Another day"),
    ),
  );

export const WeekendLine = <M>(h: Html.H<M>, { fields, onChange }: Omit<LineOptions<M>, "parse">) =>
  Line(h, [
    Word(h, "On a weekend it"),
    Pick(h, {
      label: "Weekends",
      items: WEEKENDS,
      value: fields.weekend,
      onPick: (weekend) => onChange({ weekend }),
    }),
  ]);

export const EndLine = <M>(h: Html.H<M>, { fields, onChange }: Omit<LineOptions<M>, "parse">) => {
  const counted = fields.endMode === "after_n_occurrences";

  return Line(h, [
    Word(h, "It ends"),
    Pick(h, {
      label: "Ends",
      items: END_MODES,
      value: fields.endMode,
      onPick: (endMode) => onChange({ endMode }),
    }),
    counted
      ? TextInput(h, {
          label: "Times",
          inputMode: "numeric",
          class: "w-14 text-center tabular-nums",
          value: fields.endOccurrences,
          onUpdate: (endOccurrences) => onChange({ endOccurrences }),
        })
      : null,
    counted ? Word(h, "times") : null,
    fields.endMode === "on_date"
      ? TextInput(h, {
          label: "End date",
          type: "date",
          class: "w-40",
          invalid: fields.endDate === "",
          value: fields.endDate,
          onUpdate: (endDate) => onChange({ endDate }),
        })
      : null,
  ]);
};

export const DateMatchLine = <M>(
  h: Html.H<M>,
  { fields, onChange }: Omit<LineOptions<M>, "parse">,
) =>
  Line(h, [
    Word(h, "A transaction counts for a date when it lands"),
    Pick(h, {
      label: "Date match",
      items: DATE_OPS,
      value: fields.dateOp,
      onPick: (dateOp) => onChange({ dateOp }),
    }),
  ]);
