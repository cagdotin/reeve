import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete } from "effect/ui/kit";
import { ChoiceSchema, exactMatch, indent, labelOf } from "./choice.ts";
import { cn } from "./cn.ts";
import { Input, inputClass } from "./input.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { PassEscapeOn } from "./pass-escape.ts";
import { ScrollArea } from "./scroll-area.ts";

const PickerMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  UpdatedText: { value: Schema.String },
  PressedEscape: {},
});

export const PickerEvents = UiSchema.TaggedEnum({ Updated: { value: Schema.String } });

const fields = {
  items: Schema.Array(ChoiceSchema),
  label: Schema.String,
  placeholder: Schema.optional(Schema.String),
  autofocus: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  class: Schema.optional(Schema.String),
};

export const Picker = Html.component({
  name: "Picker",
  props: Schema.Struct({ ...fields, value: Schema.String }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PickerMessage,
  events: PickerEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    UpdatedText: ($, { value }) => $.emit(PickerEvents.Updated({ value })),
    PressedEscape: ($) => $.run(PassEscapeOn.make()),
  },
  view: (h, model) => {
    const depths = new Map(h.props.items.map((item) => [item.value, item.depth]));

    return Autocomplete(h, {
      props: {
        open: model.open,
        value: h.props.value,
        items: h.props.items.map((item) => ({
          value: item.value,
          label: item.label,
          group: item.group,
        })),
        autoHighlight: true,
        openOnInputClick: true,
        disabled: h.props.disabled === true,
        sideOffset: 4,
        align: "start",
      },
      onEmit: {
        RequestedOpen: () => PickerMessage.RequestedOpen(),
        RequestedClose: () => PickerMessage.RequestedClose(),
        Updated: ({ reason, value }) =>
          reason === "escape-key"
            ? PickerMessage.PressedEscape()
            : PickerMessage.UpdatedText({ value }),
        Highlighted: constUndefined,
        Settled: constUndefined,
      },
      view: (autocomplete) =>
        autocomplete
          .inputGroup(
            h.div
              .class("relative w-full text-foreground has-disabled:opacity-64")
              .attr("data-escape-from", ""),
          )
          .children(
            Input(
              h,
              autocomplete.input(h.input.class(inputClass())).attrs({
                "aria-label": h.props.label,
                "data-slot": "autocomplete-input",
                autofocus: h.props.autofocus === true ? "" : undefined,
                placeholder: h.props.placeholder,
              }),
              h.props.class,
            ),
            autocomplete.positioner(h.div.class(layerClass("select-none"))).children(
              autocomplete
                .popup(
                  h.div.class(
                    cn(
                      PANEL,
                      FADE,
                      "max-h-[min(var(--available-height),calc(23rem+2px))] min-w-56 max-w-(--available-width) flex-col",
                    ),
                  ),
                )
                .attr("data-slot", "autocomplete-popup")
                .children(
                  autocomplete
                    .empty(
                      h.div.class(
                        "not-empty:p-2 text-center text-base text-muted-foreground sm:text-sm",
                      ),
                    )
                    .children(autocomplete.items.length === 0 ? "No matches" : null),
                  ScrollArea(h, {
                    class: "h-auto max-h-[23rem]",
                    contain: true,
                    fade: true,
                  }).children(
                    autocomplete.list(h.div.class("not-empty:scroll-py-1 not-empty:p-1")).children(
                      autocomplete.groups.map((group) =>
                        autocomplete
                          .group({
                            element: h.div.class("[[role=group]+&]:mt-1.5"),
                            group: group.key ?? "",
                          })
                          .children(
                            group.key === undefined || group.key === ""
                              ? null
                              : autocomplete
                                  .groupLabel({
                                    element: h.div.class(
                                      "px-2 py-1.5 font-medium text-muted-foreground text-xs",
                                    ),
                                    group: group.key,
                                  })
                                  .children(group.key),
                            group.items.map((item) =>
                              autocomplete
                                .item({
                                  element: h.div.class(
                                    "flex min-h-8 cursor-default select-none items-center rounded-sm px-2 py-1 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm",
                                  ),
                                  value: item.value,
                                })
                                .children(
                                  h.span
                                    .class("truncate")
                                    .style(indent(depths.get(item.value)))
                                    .children(item.label),
                                ),
                            ),
                          ),
                      ),
                    ),
                  ),
                ),
            ),
          ),
    });
  },
});

const ChoicePickerMessage = UiSchema.TaggedEnum({
  UpdatedText: { text: Schema.String },
  LeftPicker: {},
});

export const ChoicePickerEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const ChoicePicker = Html.component({
  name: "ChoicePicker",
  props: Schema.Struct({ ...fields, value: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: ChoicePickerMessage,
  events: ChoicePickerEvents,
  restore: false,
}).make({
  init: () => ({ typed: null }),
  update: {
    LeftPicker: ($) => $.evolve({ typed: null }),
    UpdatedText: ($, { text }) => {
      const next = $.evolve({ typed: text });
      const match = exactMatch($.props.items, text);

      if (match !== undefined) {
        return next.emit(ChoicePickerEvents.Picked({ value: match.value }));
      }

      return text.trim() === "" ? next.emit(ChoicePickerEvents.Picked({ value: null })) : next;
    },
  },
  view: (h, model) => {
    const { value, ...shared } = h.props;

    return h.div.on("focusout", ChoicePickerMessage.LeftPicker()).children(
      Picker(h, {
        props: { ...shared, value: model.typed ?? labelOf(shared.items, value) ?? "" },
        onEmit: { Updated: (event) => ChoicePickerMessage.UpdatedText({ text: event.value }) },
      }),
    );
  },
});
