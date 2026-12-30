import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { TextInput } from "@reeve/ui-next/input";
import { OpenBook } from "#books/components/OpenBook";
import { money, parseMoney } from "#books/format";

const AmountInputMessage = UiSchema.TaggedEnum({ UpdatedText: { text: Schema.String } });

export const AmountInputEvents = UiSchema.TaggedEnum({ Updated: { amount: Schema.Finite } });

export const AmountInput = Html.component({
  name: "AmountInput",
  props: Schema.Struct({ amount: Schema.Finite }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: AmountInputMessage,
  events: AmountInputEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ typed: null }),
  update: ($, { text }) => {
    const amount = parseMoney($.reads.book, text);
    const next = $.evolve({ typed: text });

    return amount === null ? next : next.emit(AmountInputEvents.Updated({ amount }));
  },
  view: (h, { typed }) =>
    TextInput(h, {
      label: "Amount",
      inputMode: "decimal",
      class: "tabular-nums",
      value: typed ?? money(h.reads.book, h.props.amount),
      onUpdate: (text) => AmountInputMessage.UpdatedText({ text }),
    }),
});
