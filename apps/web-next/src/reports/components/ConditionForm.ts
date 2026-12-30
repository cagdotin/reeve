import { PersistedReportCondition, RuleOp } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { OpenBook } from "#books/components/OpenBook";
import { choicesOf, optionsFor } from "#rules/choices";
import { ValueInput } from "#rules/components/value-input";
import { OP_LABELS, opsFor, ruleValue } from "#rules/model";
import { recordQueries, recordsOf } from "#rules/record-queries";
import { FIELD_CHOICES, withField, withOp, withValue } from "../conditions.ts";

const isOp = Schema.is(RuleOp);

const ConditionFormMessage = UiSchema.TaggedEnum({
  PickedField: { field: Schema.String },
  PickedOp: { op: Schema.String },
  ChangedValue: { value: Schema.Json },
  ClickedApply: {},
  ClickedCancel: {},
});

export const ConditionFormEvents = UiSchema.TaggedEnum({
  Applied: { condition: PersistedReportCondition },
  Cancelled: {},
});

export const ConditionForm = Html.component({
  name: "ConditionForm",
  props: Schema.Struct({ initial: PersistedReportCondition }),
  model: PersistedReportCondition,
  message: ConditionFormMessage,
  events: ConditionFormEvents,
  reads: { book: OpenBook },
  queries: recordQueries,
}).make({
  init: ($) => $.props.initial,
  update: {
    PickedField: ($, { field }) => {
      const picked = FIELD_CHOICES.find(({ value }) => value === field);

      return picked === undefined ? $.model : $.set(withField($.model, picked.value));
    },
    PickedOp: ($, { op }) => (isOp(op) ? $.set(withOp($.model, op)) : $.model),
    ChangedValue: ($, { value }) => $.set(withValue($.model, value)),
    ClickedApply: ($) => $.emit(ConditionFormEvents.Applied({ condition: $.model })),
    ClickedCancel: ($) => $.emit(ConditionFormEvents.Cancelled()),
  },
  view: (h, condition) => {
    const { field, op } = condition;

    return h.div.class("grid w-80 gap-2").children(
      h.div.class("grid grid-cols-2 gap-2").children(
        ChoiceSelect(h, {
          key: "field",
          props: { label: "Field", class: "w-full min-w-28", items: FIELD_CHOICES, value: field },
          onEmit: { Picked: ({ value }) => ConditionFormMessage.PickedField({ field: value }) },
        }),
        ChoiceSelect(h, {
          key: "op",
          props: {
            label: "Operator",
            class: "w-full min-w-28",
            items: opsFor(field).map((each) => ({ value: each, label: OP_LABELS[each] })),
            value: op,
          },
          onEmit: { Picked: ({ value }) => ConditionFormMessage.PickedOp({ op: value }) },
        }),
      ),
      ValueInput(h, {
        key: `${field}:${op}`,
        field,
        op,
        value: ruleValue(condition),
        label: "Value",
        options: optionsFor(field, choicesOf(recordsOf(h.queries))),
        onChange: (value) => ConditionFormMessage.ChangedValue({ value }),
      }),
      h.div
        .class("flex justify-end gap-1.5")
        .children(
          Button(h, { variant: "ghost" })
            .on("click", ConditionFormMessage.ClickedCancel())
            .children("Cancel"),
          Button(h).on("click", ConditionFormMessage.ClickedApply()).children("Apply"),
        ),
    );
  },
});
