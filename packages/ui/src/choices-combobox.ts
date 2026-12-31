import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";
import { X } from "lucide";
import { ChoiceSchema, indent } from "./choice.ts";
import { cn } from "./cn.ts";
import { Icon, Tick } from "./icon.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { PassEscapeOn } from "./pass-escape.ts";
import { ScrollArea } from "./scroll-area.ts";

const ChoicesComboboxMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  UpdatedText: { text: Schema.String },
  PickedValues: { values: Schema.Array(Schema.String) },
  PressedEscape: {},
});

export const ChoicesComboboxEvents = UiSchema.TaggedEnum({
  Picked: { values: Schema.Array(Schema.String) },
});

const isText = Schema.is(Schema.String);

const isTexts = Schema.is(Schema.Array(Schema.String));

export const ChoicesCombobox = Html.component({
  name: "ChoicesCombobox",
  props: Schema.Struct({
    items: Schema.Array(ChoiceSchema),
    value: Schema.Array(Schema.String),
    label: Schema.String,
    placeholder: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean, text: Schema.String }),
  message: ChoicesComboboxMessage,
  events: ChoicesComboboxEvents,
  restore: false,
}).make({
  init: () => ({ open: false, text: "" }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false, text: "" }),
    UpdatedText: ($, { text }) => $.evolve({ text }),
    PressedEscape: ($) => $.run(PassEscapeOn.make()),
    PickedValues: ($, { values }) => $.emit(ChoicesComboboxEvents.Picked({ values })),
  },
  view: (h, model) => {
    const { items, label, placeholder } = h.props;
    const value = items.flatMap((item) => (h.props.value.includes(item.value) ? [item.value] : []));
    const depths = new Map(items.map((item) => [item.value, item.depth]));
    const labels = new Map(items.map((item) => [item.value, item.label]));

    return Combobox(h, {
      props: {
        open: model.open,
        multiple: true,
        value,
        inputValue: model.text,
        items: items.map((item) => ({
          value: item.value,
          label: item.label,
          group: item.group,
        })),
        autoHighlight: true,
        openOnInputClick: true,
        sideOffset: 4,
        align: "start",
      },
      onEmit: {
        RequestedOpen: () => ChoicesComboboxMessage.RequestedOpen(),
        RequestedClose: () => ChoicesComboboxMessage.RequestedClose(),
        RequestedInputValue: ({ inputValue }) =>
          ChoicesComboboxMessage.UpdatedText({ text: inputValue }),
        Picked: (event) => {
          if (event.reason === "escape-key") {
            return ChoicesComboboxMessage.PressedEscape();
          }

          if (isTexts(event.value)) {
            return ChoicesComboboxMessage.PickedValues({ values: event.value });
          }

          return isText(event.value)
            ? ChoicesComboboxMessage.PickedValues({ values: [event.value] })
            : undefined;
        },
        Highlighted: constUndefined,
        Settled: constUndefined,
      },
      view: (combobox) =>
        combobox
          .chips(
            h.div.class(
              "relative inline-flex min-h-9 w-full flex-wrap gap-1 rounded-lg border border-input bg-background not-dark:bg-clip-padding p-[calc(--spacing(1)-1px)] text-base shadow-xs/5 outline-none ring-ring/24 transition-shadow *:min-h-7 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-within:border-ring focus-within:ring-[3px] has-disabled:pointer-events-none has-data-[size=lg]:min-h-10 has-data-[size=sm]:min-h-8 has-aria-invalid:border-destructive/36 has-disabled:opacity-64 has-[:disabled,:focus-within,[aria-invalid]]:shadow-none focus-within:has-aria-invalid:border-destructive/64 focus-within:has-aria-invalid:ring-destructive/16 has-data-[size=lg]:*:min-h-8 has-data-[size=sm]:*:min-h-6 sm:min-h-8 sm:text-sm sm:has-data-[size=lg]:min-h-9 sm:has-data-[size=sm]:min-h-7 sm:*:min-h-6 sm:has-data-[size=lg]:*:min-h-7 sm:has-data-[size=sm]:*:min-h-5 dark:not-has-disabled:bg-input/32 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            ),
          )
          .attrs({ "data-slot": "combobox-chips", "data-escape-from": "" })
          .children(
            value.map((picked) =>
              combobox
                .chip({
                  element: h.div.class(
                    "flex items-center rounded-[calc(var(--radius-md)-1px)] bg-accent ps-2 font-medium text-accent-foreground text-sm outline-none sm:text-xs/(--text-xs--line-height) [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
                  ),
                  value: picked,
                })
                .children(
                  labels.get(picked) ?? picked,
                  combobox
                    .chipRemove({
                      element: h.button
                        .class(
                          "h-full shrink-0 cursor-pointer px-1.5 opacity-80 hover:opacity-100 [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
                        )
                        .attr("aria-label", `Remove ${labels.get(picked) ?? picked}`),
                      value: picked,
                    })
                    .children(Icon(h, X)),
                ),
            ),
            combobox
              .input(
                h.input.class(
                  "min-w-12 flex-1 text-base text-foreground outline-none sm:text-sm [[data-slot=combobox-chip]+&]:ps-0.5 ps-2",
                ),
              )
              .attrs({
                "aria-label": label,
                placeholder: value.length === 0 ? placeholder : undefined,
              }),
            combobox.positioner(h.div.class(layerClass("select-none"))).children(
              combobox
                .popup(
                  h.div.class(
                    cn(
                      PANEL,
                      FADE,
                      "max-h-[min(var(--available-height),calc(23rem+2px))] min-w-56 max-w-(--available-width) flex-col",
                    ),
                  ),
                )
                .children(
                  combobox
                    .empty(h.div.class("not-empty:p-2 text-center text-muted-foreground text-sm"))
                    .children(combobox.items.length === 0 ? "No matches" : null),
                  ScrollArea(h, {
                    class: "h-auto max-h-[23rem]",
                    contain: true,
                    fade: true,
                  }).children(
                    combobox.list(h.div.class("not-empty:scroll-py-1 not-empty:p-1")).children(
                      combobox.groups.map((group) =>
                        combobox
                          .group({
                            element: h.div.class("[[role=group]+&]:mt-1.5"),
                            group: group.key ?? "",
                          })
                          .children(
                            group.key === undefined || group.key === ""
                              ? null
                              : combobox
                                  .groupLabel({
                                    element: h.div.class(
                                      "px-2 py-1.5 font-medium text-muted-foreground text-xs",
                                    ),
                                    group: group.key,
                                  })
                                  .children(group.key),
                            group.items.map((item) =>
                              combobox
                                .item({
                                  element: h.div.class(
                                    "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-default grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
                                  ),
                                  value: item.value,
                                })
                                .children(
                                  h.span
                                    .class("col-start-1")
                                    .children(value.includes(item.value) ? Tick(h) : null),
                                  h.span
                                    .class("col-start-2 min-w-0 truncate")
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
