import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { cellClass } from "@reeve/ui/input";
import { onceLeft } from "@reeve/ui/leaving";

const CellInputMessage = UiSchema.TaggedEnum({
  FocusedCell: {},
  UpdatedDraft: { text: Schema.String },
  PressedEnter: {},
  PressedEscape: {},
  LeftCell: {},
});

export const CellInputEvents = UiSchema.TaggedEnum({
  Drafted: { text: Schema.NullOr(Schema.String) },
  Committed: { text: Schema.String },
});

const Cell = Html.ref("Cell", "input");

const blur = HtmlCommand.Blur.make({ ref: Cell }).pipe(Command.asNoop);

export const CellInput = Html.component({
  name: "CellInput",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.optional(Schema.String),
    figure: Schema.optional(Schema.Boolean),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.NullOr(Schema.Struct({ draft: Schema.String, opened: Schema.String })),
  message: CellInputMessage,
  events: CellInputEvents,
  restore: false,
}).make({
  init: () => null,
  update: {
    FocusedCell: ($) => {
      if ($.model !== null) {
        return $.model;
      }
      const { value } = $.props;
      return $.set({ draft: value, opened: value }).run(
        HtmlCommand.Select.make({ ref: Cell }).pipe(Command.asNoop),
      );
    },
    UpdatedDraft: ($, { text }) =>
      $.set({ draft: text, opened: $.model?.opened ?? $.props.value }).emit(
        CellInputEvents.Drafted({ text }),
      ),
    PressedEnter: ($) => $.run(blur),
    PressedEscape: ($) =>
      $.set(null)
        .emit(CellInputEvents.Drafted({ text: null }))
        .run(blur),
    LeftCell: ($) => {
      if ($.model === null) {
        return null;
      }
      const { draft, opened } = $.model;
      return $.set(null).emit(
        draft === opened
          ? CellInputEvents.Drafted({ text: null })
          : CellInputEvents.Committed({ text: draft }),
      );
    },
  },
  view: (h, model) => {
    const { class: className, figure, label, placeholder, value } = h.props;
    return h.input
      .ref(Cell)
      .class(cn(cellClass(), figure === true && "text-right tabular-nums", className))
      .attrs({ "aria-label": label, "data-slot": "cell", placeholder })
      .value(model?.draft ?? value)
      .on("focus", CellInputMessage.FocusedCell())
      .on("input", (input) => CellInputMessage.UpdatedDraft({ text: input.value }))
      .on("blur", onceLeft(CellInputMessage.LeftCell()))
      .on("keydown", ({ key }) => {
        if (key === "Enter") {
          return CellInputMessage.PressedEnter();
        }
        return key === "Escape" ? CellInputMessage.PressedEscape() : undefined;
      });
  },
});
