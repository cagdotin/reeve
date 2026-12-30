import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select as KitSelect } from "effect/ui/kit";
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide";
import type { Choice } from "./choice.ts";
import { ChoiceSchema, indent, labelOf, sectionsOf } from "./choice.ts";
import { cn } from "./cn.ts";
import { Icon, IconSchema, Tick } from "./icon.ts";
import { layerClass, PANEL } from "./layer.ts";
import { ScrollArea } from "./scroll-area.ts";

const TRIGGER =
  "relative inline-flex min-h-9 w-full min-w-36 select-none items-center justify-between gap-2 rounded-lg border border-input bg-background not-dark:bg-clip-padding px-[calc(--spacing(3)-1px)] text-left text-base text-foreground shadow-xs/5 outline-none ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 focus-visible:border-ring focus-visible:ring-[3px] aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/16 data-disabled:pointer-events-none data-disabled:opacity-64 sm:min-h-8 sm:text-sm dark:bg-input/32 dark:aria-invalid:ring-destructive/24 dark:not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [[data-disabled],:focus-visible,[aria-invalid],[data-pressed]]:shadow-none";

const ITEM =
  "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-default grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0";

const ARROW =
  "absolute inset-x-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:h-[200%] before:from-50% before:from-popover";

const ScrollArrow = <M>(h: Html.H<M>, direction: "up" | "down") =>
  h.div
    .class(
      cn(
        ARROW,
        direction === "up"
          ? "top-0 before:top-px before:rounded-t-[calc(var(--radius-lg)-1px)] before:bg-linear-to-b"
          : "bottom-0 before:bottom-px before:rounded-b-[calc(var(--radius-lg)-1px)] before:bg-linear-to-t",
      ),
    )
    .children(Icon(h, direction === "up" ? ChevronUp : ChevronDown, "relative size-4.5 sm:size-4"));

const ChoiceSelectMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  PickedItem: { value: Schema.NullOr(Schema.String) },
});

export const ChoiceSelectEvents = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const ChoiceSelect = Html.component({
  name: "ChoiceSelect",
  props: Schema.Struct({
    items: Schema.Array(ChoiceSchema),
    value: Schema.NullOr(Schema.String),
    label: Schema.optional(Schema.String),
    placeholder: Schema.optional(Schema.String),
    disabled: Schema.optional(Schema.Boolean),
    class: Schema.optional(Schema.String),
    icon: Schema.optional(IconSchema),
    leading: Schema.optional(ChoiceSchema),
    shown: Schema.optional(Schema.Struct({ text: Schema.String, class: Schema.String })),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ChoiceSelectMessage,
  events: ChoiceSelectEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    PickedItem: ($, { value }) =>
      value === null ? $.model : $.emit(ChoiceSelectEvents.Picked({ value })),
  },
  view: (h, model) => {
    const { icon, items, label, leading, placeholder, shown, value } = h.props;
    const all = leading === undefined ? items : [leading, ...items];

    return KitSelect(h, {
      props: {
        open: model.open,
        value,
        items: all.map((item) => ({ value: item.value, label: item.label })),
        disabled: h.props.disabled === true,
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: () => ChoiceSelectMessage.RequestedOpen(),
        RequestedClose: () => ChoiceSelectMessage.RequestedClose(),
        Picked: (event) =>
          ChoiceSelectMessage.PickedItem({
            value: Schema.is(Schema.String)(event.value) ? event.value : null,
          }),
        Settled: constUndefined,
      },
      view: (select) => {
        const row = (item: Choice) =>
          select
            .item({
              element: h.div.class(ITEM).attr("data-slot", "select-item"),
              value: item.value,
            })
            .children(
              h.span.class("col-start-1").children(item.value === value ? Tick(h) : null),
              select
                .itemText(h.div.class("wrap-anywhere col-start-2 min-w-0"))
                .children(h.span.class("truncate").style(indent(item.depth)).children(item.label)),
            );

        return h.div.class("contents").children(
          select
            .trigger(h.button.class(cn(TRIGGER, h.props.class)))
            .attrs({ "aria-label": label, "data-slot": "select-trigger" })
            .children(
              icon === undefined ? null : Icon(h, icon, "size-3.5 opacity-60"),
              shown === undefined
                ? select
                    .value(
                      h.span.class(
                        cn("flex-1 truncate", value === null && "text-muted-foreground"),
                      ),
                    )
                    .children(value === null ? (placeholder ?? "") : null)
                : h.span.class(cn("flex-1 truncate", shown.class)).children(shown.text),
              select
                .icon(h.span)
                .attr("data-slot", "select-icon")
                .children(Icon(h, ChevronsUpDown, "-me-1 size-4.5 opacity-80 sm:size-4")),
            ),
          select.positioner(h.div.class(layerClass("select-none"))).children(
            select
              .popup(
                h.div.class(
                  "origin-(--transform-origin) overflow-visible! text-foreground outline-none",
                ),
              )
              .attr("data-slot", "select-popup")
              .children(
                select.scrollUpArrow({ element: ScrollArrow(h, "up") }) ?? null,
                select.scrollDownArrow({ element: ScrollArrow(h, "down") }) ?? null,
                h.div.class(cn(PANEL, "h-full min-w-(--anchor-width)")).children(
                  select.list(ScrollArea(h, { class: "max-h-(--available-height)" })).children(
                    h.div.class("p-1").children(
                      leading === undefined
                        ? null
                        : [
                            row(leading),
                            h.div
                              .key("rule")
                              .class("mx-2 my-1 h-px bg-border")
                              .attr("aria-hidden", "true"),
                          ],
                      sectionsOf(items).map((section) =>
                        h.div
                          .key(section.group)
                          .children(
                            section.group === ""
                              ? null
                              : h.div
                                  .class("px-2 py-1.5 font-medium text-muted-foreground text-xs")
                                  .children(section.group),
                            section.items.map(row),
                          ),
                      ),
                    ),
                  ),
                ),
              ),
          ),
        );
      },
    });
  },
});

const isTexts = Schema.is(Schema.Array(Schema.String));

const ChoicesSelectMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  PickedItems: { values: Schema.Array(Schema.String) },
});

export const ChoicesSelectEvents = UiSchema.TaggedEnum({
  Picked: { values: Schema.Array(Schema.String) },
});

const NAMED = 2;

export const ChoicesSelect = Html.component({
  name: "ChoicesSelect",
  props: Schema.Struct({
    items: Schema.Array(ChoiceSchema),
    value: Schema.Array(Schema.String),
    label: Schema.String,
    none: Schema.String,
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ChoicesSelectMessage,
  events: ChoicesSelectEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    PickedItems: ($, { values }) => $.emit(ChoicesSelectEvents.Picked({ values })),
  },
  view: (h, model) => {
    const { items, label, none, value } = h.props;

    const shown = () => {
      if (value.length === 0) {
        return none;
      }

      return value.length > NAMED
        ? `${value.length} selected`
        : value.map((each) => labelOf(items, each) ?? each).join(", ");
    };

    return KitSelect(h, {
      props: {
        open: model.open,
        multiple: true,
        value,
        items: items.map((item) => ({ value: item.value, label: item.label })),
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: () => ChoicesSelectMessage.RequestedOpen(),
        RequestedClose: () => ChoicesSelectMessage.RequestedClose(),
        Picked: (event) =>
          isTexts(event.value)
            ? ChoicesSelectMessage.PickedItems({ values: event.value })
            : undefined,
        Settled: constUndefined,
      },
      view: (select) =>
        h.div.class("contents").children(
          select
            .trigger(h.button.class(cn(TRIGGER, h.props.class)))
            .attrs({ "aria-label": label, "data-slot": "select-trigger" })
            .children(
              select
                .value(
                  h.span.class(
                    cn("flex-1 truncate", value.length === 0 && "text-muted-foreground"),
                  ),
                )
                .children(shown()),
              select
                .icon(h.span)
                .children(Icon(h, ChevronsUpDown, "-me-1 size-4.5 opacity-80 sm:size-4")),
            ),
          select.positioner(h.div.class(layerClass("select-none"))).children(
            select
              .popup(
                h.div.class(
                  "origin-(--transform-origin) overflow-visible! text-foreground outline-none",
                ),
              )
              .attr("data-slot", "select-popup")
              .children(
                select.scrollUpArrow({ element: ScrollArrow(h, "up") }) ?? null,
                select.scrollDownArrow({ element: ScrollArrow(h, "down") }) ?? null,
                h.div.class(cn(PANEL, "h-full min-w-(--anchor-width)")).children(
                  select.list(ScrollArea(h, { class: "max-h-(--available-height)" })).children(
                    h.div.class("p-1").children(
                      items.map((item) =>
                        select
                          .item({
                            element: h.div.class(ITEM).attr("data-slot", "select-item"),
                            value: item.value,
                          })
                          .children(
                            h.span
                              .class("col-start-1")
                              .children(value.includes(item.value) ? Tick(h) : null),
                            select
                              .itemText(h.div.class("wrap-anywhere col-start-2 min-w-0"))
                              .children(h.span.style(indent(item.depth)).children(item.label)),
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
