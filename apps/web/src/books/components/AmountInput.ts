import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { cellClass } from "@reeve/ui/input";
import { onceLeft } from "@reeve/ui/leaving";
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

const shown = (book: Parameters<typeof money>[0], value: number) =>
  value === 0 ? "" : money(book, value);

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
  model: Schema.NullOr(Schema.Struct({ draft: Schema.String, opened: Schema.String })),
  message: AmountInputMessage,
  events: AmountInputEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => null,
  update: {
    FocusedField: ($) => {
      if ($.model !== null) {
        return $.model;
      }
      const { value } = $.props;
      const opened = shown($.reads.book, value);
      return $.set({ draft: opened, opened }).run(
        HtmlCommand.Select.make({ ref: Field }).pipe(Command.asNoop),
      );
    },
    UpdatedDraft: ($, { text }) =>
      $.set({ draft: text, opened: $.model?.opened ?? shown($.reads.book, $.props.value) }),
    PressedEnter: ($) => $.run(blur),
    PressedEscape: ($) => $.set(null).run(blur),
    LeftField: ($) => {
      if ($.model === null) {
        return null;
      }
      const { draft, opened } = $.model;
      const amount = draft.trim() === "" ? 0 : parseMoney($.reads.book, draft);
      const left = $.set(null);
      return draft === opened || amount === null || amount === $.props.value
        ? left
        : left.emit(AmountInputEvents.Committed({ amount }));
    },
  },
  view: (h, model) => {
    const { book } = h.reads;
    const { class: className, disabled, label, value, zeroAsBlank } = h.props;
    const blank = zeroAsBlank === true;
    return h.input
      .ref(Field)
      .class(cn(cellClass("pb-px text-right tabular-nums disabled:pointer-events-none"), className))
      .attrs({
        "aria-label": label,
        "data-slot": "cell",
        inputmode: "decimal",
        placeholder: blank ? money(book, 0) : undefined,
      })
      .disabled(disabled === true)
      .value(model?.draft ?? (blank && value === 0 ? "" : money(book, value)))
      .on("focus", AmountInputMessage.FocusedField())
      .on("input", (input) => AmountInputMessage.UpdatedDraft({ text: input.value }))
      .on("blur", onceLeft(AmountInputMessage.LeftField()))
      .on("keydown", ({ key }) => {
        if (key === "Enter") {
          return AmountInputMessage.PressedEnter();
        }
        return key === "Escape" ? AmountInputMessage.PressedEscape() : undefined;
      });
  },
});
