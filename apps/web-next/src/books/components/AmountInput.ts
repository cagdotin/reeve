import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { money, parseMoney } from "../format.ts";
import { OpenBook } from "./OpenBook.ts";

const AmountInputMessage = UiSchema.TaggedEnum({
  FocusedField: {},
  UpdatedDraft: { text: Schema.String },
  PressedEnter: {},
  PressedEscape: {},
  LeftField: {},
});

export const AmountInputEvents = UiSchema.TaggedEnum({ Committed: { amount: Schema.Finite } });

const Field = Html.ref("AmountField", "input");

const blur = HtmlCommand.Blur.make({ ref: Field }).pipe(Command.asNoop);

export const AmountInput = Html.component({
  name: "AmountInput",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.Finite,
    zeroAsBlank: Schema.optional(Schema.Boolean),
    disabled: Schema.optional(Schema.Boolean),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ draft: Schema.NullOr(Schema.String) }),
  message: AmountInputMessage,
  events: AmountInputEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ draft: null }),
  update: {
    FocusedField: ($) => {
      const { value } = $.props;

      return $.set({ draft: value === 0 ? "" : money($.reads.book, value) }).run(
        HtmlCommand.Select.make({ ref: Field }).pipe(Command.asNoop),
      );
    },
    UpdatedDraft: ($, { text }) => $.set({ draft: text }),
    PressedEnter: ($) => $.run(blur),
    PressedEscape: ($) => $.set({ draft: null }).run(blur),
    LeftField: ($) => {
      const { draft } = $.model;

      if (draft === null) {
        return $.model;
      }

      const amount = draft.trim() === "" ? 0 : parseMoney($.reads.book, draft);
      const left = $.set({ draft: null });

      return amount === null || amount === $.props.value
        ? left
        : left.emit(AmountInputEvents.Committed({ amount }));
    },
  },
  view: (h, { draft }) => {
    const { book } = h.reads;
    const { class: className, disabled, label, value, zeroAsBlank } = h.props;
    const blank = zeroAsBlank === true;

    return h.input
      .ref(Field)
      .class(
        cn(
          "h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 pb-px text-right text-[13px] tabular-nums outline-none hover:border-input focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/24 disabled:pointer-events-none",
          className,
        ),
      )
      .attrs({
        "aria-label": label,
        inputmode: "decimal",
        placeholder: blank ? money(book, 0) : undefined,
      })
      .disabled(disabled === true)
      .value(draft ?? (blank && value === 0 ? "" : money(book, value)))
      .on("focus", AmountInputMessage.FocusedField())
      .on("input", (input) => AmountInputMessage.UpdatedDraft({ text: input.value }))
      .on("blur", AmountInputMessage.LeftField())
      .on("keydown", ({ key }) => {
        if (key === "Enter") {
          return AmountInputMessage.PressedEnter();
        }

        return key === "Escape" ? AmountInputMessage.PressedEscape() : undefined;
      });
  },
});
