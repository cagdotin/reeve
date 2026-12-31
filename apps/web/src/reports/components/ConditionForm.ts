import { PersistedReportCondition, RuleOp } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { ChoiceSelect } from "@reeve/ui/select";
import { OpenBook } from "#books/components/OpenBook";
import { choicesOf, optionsFor } from "#rules/choices";
import { ValueInput } from "#rules/components/value-input";
import { OP_LABELS, opsFor, ruleValue } from "#rules/model";
import { recordQueries, recordsOf } from "#rules/record-queries";
import { FIELD_CHOICES, withField, withOp, withValue } from "../conditions.ts";

const ConditionFormMessage = UiSchema.TaggedEnum({
  PickedField: { field: PersistedReportCondition.fields.field },
  PickedOp: { op: RuleOp },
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
    PickedField: ($, { field }) => $.set(withField($.model, field)),
    PickedOp: ($, { op }) => $.set(withOp($.model, op)),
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
          label: "Field",
          class: "w-full min-w-28",
          items: FIELD_CHOICES,
          value: field,
          onPick: (picked) => ConditionFormMessage.PickedField({ field: picked }),
        }),
        ChoiceSelect(h, {
          key: "op",
          label: "Operator",
          class: "w-full min-w-28",
          items: opsFor(field).map((each) => ({ value: each, label: OP_LABELS[each] })),
          value: op,
          onPick: (value) => ConditionFormMessage.PickedOp({ op: value }),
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
