import type { Book } from "@reeve/contract";
import type { RuleAction, RuleCondition } from "@reeve/contract/catalog";
import { RuleField, RuleOp, RuleSetField } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Lock, Settings2, X } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { Menu } from "@reeve/ui-next/menu";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { money } from "#books/format";
import { optionsFor } from "../choices.ts";
import type { RuleChoices } from "../choices.ts";
import {
  ACTION_OPS,
  actionWithOp,
  modeOf,
  withField,
  withMode,
  withOp,
  withSetField,
} from "../editing.ts";
import type { SetAction } from "../editing.ts";
import { CONDITION_FIELDS, OP_LABELS, opsFor, ruleValue, SET_FIELDS } from "../model.ts";
import type { Names } from "../model.ts";
import { actionClause, conditionClause } from "../sentence.ts";
import type { Clause } from "../sentence.ts";
import { ValueInput } from "./value-input.ts";

const ROW =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.25rem] items-center gap-2 [&>:first-child]:col-span-3";

const LOCKED_ROW =
  "grid grid-cols-[2rem_minmax(0,1fr)_3.25rem] items-center gap-2 max-md:grid-cols-[minmax(0,1fr)_auto]";

const VALUE = "col-span-2 grid min-w-0";

const FIELD_ITEMS = [
  ...CONDITION_FIELDS.map(({ field, label }) => ({ value: field, label })),
  { value: "payee_name", label: "Payee name" },
];

const SET_FIELD_ITEMS = SET_FIELDS.map(({ field, label }) => ({ value: field, label }));

const isField = Schema.is(RuleField);

const isOp = Schema.is(RuleOp);

const isSetField = Schema.is(RuleSetField);

const isEditableOp = Schema.is(Schema.Literals(ACTION_OPS.map(({ value }) => value)));

const MODES = [
  {
    id: "mode",
    items: [
      { value: "value", label: "Use a value" },
      { value: "template", label: "Use a template" },
      { value: "formula", label: "Use a formula" },
    ],
  },
];

const isMode = Schema.is(Schema.Literals(["value", "template", "formula"]));

interface RowOptions<M> {
  readonly id: number;
  readonly word: string;
  readonly book: Book;
  readonly choices: RuleChoices;
  readonly names: Names;
  readonly locked: boolean;
  readonly onRemove: M;
}

const Word = <M>(h: Html.H<M>, word: string) =>
  h.span.class("text-left text-[13px] text-muted-foreground").children(word);

const RemoveButton = <M>(h: Html.H<M>, label: string, onRemove: M) =>
  Button(h, { size: "icon", variant: "ghost" })
    .attr("aria-label", label)
    .on("click", onRemove)
    .children(Icon(h, X));

const LockMark = <M>(h: Html.H<M>) =>
  h.span
    .class("flex justify-end pe-1 text-muted-foreground")
    .attr("title", "Set by the schedule")
    .children(
      Icon(h, Lock, "size-3.5").attrs({
        "aria-hidden": undefined,
        "aria-label": "Set by the schedule",
        role: "img",
      }),
    );

const Sentence = <M>(h: Html.H<M>, word: string, { lead, value }: Clause) => [
  h.span.class("text-left text-[13px] text-muted-foreground max-md:hidden").children(word),
  h.span
    .class(
      "flex h-8 min-w-0 items-center gap-1 truncate rounded-lg bg-muted/60 px-2 text-[13px] text-muted-foreground",
    )
    .children(lead, " ", h.span.class("truncate text-foreground").children(value)),
];

export interface ConditionRowOptions<M> extends RowOptions<M> {
  readonly condition: RuleCondition;
  readonly onChange: (condition: RuleCondition) => M;
}

export const ConditionRow = <M>(h: Html.H<M>, options: ConditionRowOptions<M>) => {
  const { book, choices, condition, id, locked, names, onChange, onRemove, word } = options;
  const key = `condition-${id}`;

  if (locked) {
    return h.div
      .key(key)
      .class(LOCKED_ROW)
      .children(
        ...Sentence(
          h,
          word,
          conditionClause(condition, names, (amount) => money(book, amount)),
        ),
        LockMark(h),
      );
  }

  return h.div
    .key(key)
    .class(ROW)
    .children(
      Word(h, word),
      ChoiceSelect(h, {
        key: `${key}-field`,
        props: { items: FIELD_ITEMS, label: "Condition field", value: condition.field },
        onEmit: {
          Picked: ({ value }) =>
            isField(value) ? onChange(withField(condition, value)) : undefined,
        },
      }),
      ChoiceSelect(h, {
        key: `${key}-op`,
        props: {
          items: opsFor(condition.field).map((op) => ({ value: op, label: OP_LABELS[op] })),
          label: "Condition operator",
          value: condition.op,
        },
        onEmit: {
          Picked: ({ value }) => (isOp(value) ? onChange(withOp(condition, value)) : undefined),
        },
      }),
      h.div.class(VALUE).children(
        ValueInput(h, {
          key: `${key}:${condition.field}:${condition.op}`,
          field: condition.field,
          op: condition.op,
          label: "Value",
          value: ruleValue(condition),
          options: optionsFor(condition.field, choices),
          onChange: (value) => onChange({ ...condition, value }),
        }),
      ),
      h.span
        .class("flex items-center justify-end gap-0.5")
        .children(RemoveButton(h, "Remove condition", onRemove)),
    );
};

export interface ActionRowOptions<M> extends RowOptions<M> {
  readonly action: RuleAction;
  readonly onChange: (action: RuleAction) => M;
}

const setValue = <M>(
  h: Html.H<M>,
  key: string,
  action: SetAction,
  { choices, onChange }: ActionRowOptions<M>,
) =>
  ({
    template: () =>
      TextInput(h, {
        label: "Template",
        placeholder: "{{notes}}",
        value: action.template ?? "",
        onUpdate: (template) => onChange({ ...action, template }),
      }),
    formula: () =>
      TextInput(h, {
        label: "Formula",
        placeholder: "=amount / 2",
        class: "tabular-nums",
        value: action.formula ?? "",
        onUpdate: (formula) => onChange({ ...action, formula }),
      }),
    value: () =>
      ValueInput(h, {
        key: `${key}:${action.field}`,
        field: action.field,
        op: "is",
        label: "New value",
        value: ruleValue(action),
        options: optionsFor(action.field, choices),
        onChange: (value) => onChange({ ...action, value }),
      }),
  })[modeOf(action)]();

export const ActionRow = <M>(h: Html.H<M>, options: ActionRowOptions<M>) => {
  const { action, book, id, locked, names, onChange, onRemove, word } = options;
  const key = `action-${id}`;
  const remove = RemoveButton(h, "Remove action", onRemove);

  if (action.op === "set-split-amount" || action.op === "link-schedule") {
    return h.div
      .key(key)
      .class(LOCKED_ROW)
      .children(
        ...Sentence(
          h,
          word,
          actionClause(action, names, (amount) => money(book, amount)),
        ),
        h.span
          .class("flex items-center justify-end gap-0.5")
          .children(locked ? LockMark(h) : remove),
      );
  }

  return h.div
    .key(key)
    .class(ROW)
    .children(
      Word(h, word),
      ChoiceSelect(h, {
        key: `${key}-op`,
        props: { items: ACTION_OPS, label: "Action", value: action.op },
        onEmit: {
          Picked: ({ value }) => (isEditableOp(value) ? onChange(actionWithOp(value)) : undefined),
        },
      }),
      action.op === "delete-transaction" ? h.span.class("col-span-2 max-md:hidden") : null,
      action.op === "prepend-notes" || action.op === "append-notes"
        ? TextInput(h, {
            label: "Text",
            class: "col-span-2 max-md:col-span-1",
            value: action.value,
            onUpdate: (value) => onChange({ ...action, value }),
          })
        : null,
      action.op === "set"
        ? ChoiceSelect(h, {
            key: `${key}-field`,
            props: { items: SET_FIELD_ITEMS, label: "Action field", value: action.field },
            onEmit: {
              Picked: ({ value }) =>
                isSetField(value) ? onChange(withSetField(action, value)) : undefined,
            },
          })
        : null,
      action.op === "set" ? h.div.class(VALUE).children(setValue(h, key, action, options)) : null,
      h.span.class("flex items-center justify-end gap-0.5").children(
        action.op === "set"
          ? Menu(h, {
              key: `${key}-mode`,
              align: "end",
              groups: MODES,
              onPick: (mode) => (isMode(mode) ? onChange(withMode(action, mode)) : undefined),
              trigger: (trigger) =>
                trigger({
                  element: Button(h, { size: "icon", variant: "ghost" })
                    .attr("aria-label", "Value, template or formula")
                    .children(Icon(h, Settings2)),
                }),
            })
          : null,
        remove,
      ),
    );
};
