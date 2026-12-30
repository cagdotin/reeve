import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { TextInput } from "@reeve/ui-next/input";
import { OpenBook } from "#books/components/OpenBook";
import { readNumber, writtenNumber } from "../assumptions.ts";

const AssumptionMessage = UiSchema.TaggedEnum({
  UpdatedText: { text: Schema.String },
  LeftField: {},
});

export const AssumptionEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.NullOr(Schema.Finite) },
});

export const AssumptionInput = Html.component({
  name: "AssumptionInput",
  props: Schema.Struct({
    label: Schema.String,
    kind: Schema.Literals(["percent", "money"]),
    value: Schema.NullOr(Schema.Finite),
    placeholder: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: AssumptionMessage,
  events: AssumptionEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ typed: null }),
  update: {
    UpdatedText: ($, { text }) => {
      const value = readNumber($.reads.book, $.props.kind, text);
      const next = $.evolve({ typed: text });

      return value === undefined ? next : next.emit(AssumptionEvents.Changed({ value }));
    },
    LeftField: ($) => $.evolve({ typed: null }),
  },
  view: (h, { typed }) => {
    const { kind, label, placeholder, value } = h.props;

    return h.label
      .class("flex items-center gap-1.5 text-sm text-muted-foreground")
      .on("focusout", AssumptionMessage.LeftField())
      .children(
        label,
        TextInput(h, {
          label,
          inputMode: "decimal",
          class: kind === "money" ? "w-28 tabular-nums" : "w-20",
          placeholder,
          value: typed ?? writtenNumber(h.reads.book, kind, value),
          onUpdate: (text) => AssumptionMessage.UpdatedText({ text }),
        }),
        kind === "percent" ? "%" : null,
      );
  },
});
