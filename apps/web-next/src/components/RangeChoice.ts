import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { ALL_TIME, RANGE_PRESETS, rangeItems } from "./insights.ts";

const RangeChoiceMessage = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const RangeChoiceEvents = UiSchema.TaggedEnum({
  Picked: { months: Schema.NullOr(Schema.Finite) },
});

export const RangeChoice = Html.component({
  name: "RangeChoice",
  props: Schema.Struct({ months: Schema.NullOr(Schema.Finite) }),
  model: Schema.Null,
  message: RangeChoiceMessage,
  events: RangeChoiceEvents,
}).make({
  init: () => null,
  update: ($, { value }) =>
    $.emit(RangeChoiceEvents.Picked({ months: value === ALL_TIME ? null : Number(value) })),
  view: (h) => {
    const { months } = h.props;

    return ChoiceSelect(h, {
      props: {
        label: "Date range",
        class: "w-auto min-w-28",
        items: rangeItems(RANGE_PRESETS, months),
        value: months === null ? ALL_TIME : String(months),
      },
      onEmit: { Picked: ({ value }) => RangeChoiceMessage.Picked({ value }) },
    });
  },
});
