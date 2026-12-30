import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";
import { ChevronDown, Search } from "lucide";
import { buttonClass } from "./button.ts";
import { cn } from "./cn.ts";
import { Icon, Tick } from "./icon.ts";
import { inputClass, inputFrameClass } from "./input.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { ScrollArea } from "./scroll-area.ts";

export const SearchChoiceSchema = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  group: Schema.optional(Schema.String),
  hint: Schema.optional(Schema.String),
  about: Schema.optional(Schema.String),
});

export type SearchChoice = typeof SearchChoiceSchema.Type;

export const choicesMatching = (
  items: readonly SearchChoice[],
  query: string,
): readonly SearchChoice[] => {
  const wanted = query.trim().toLowerCase();

  return items.filter(({ about = "", label }) =>
    `${label} ${about}`.toLowerCase().includes(wanted),
  );
};

const SearchSelectMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  UpdatedQuery: { query: Schema.String },
  PickedValue: { value: Schema.String },
});

export const SearchSelectEvents = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const plain = ({ group, label, value }: SearchChoice) => ({ value, label, group });

const isText = Schema.is(Schema.String);

export const SearchSelect = Html.component({
  name: "SearchSelect",
  props: Schema.Struct({
    items: Schema.Array(SearchChoiceSchema),
    value: Schema.NullOr(Schema.String),
    shown: Schema.String,
    label: Schema.String,
    popupLabel: Schema.String,
    search: Schema.String,
    empty: Schema.String,
  }),
  model: Schema.Struct({ open: Schema.Boolean, query: Schema.String }),
  message: SearchSelectMessage,
  events: SearchSelectEvents,
  restore: false,
}).make({
  init: () => ({ open: false, query: "" }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true, query: "" }),
    RequestedClose: ($) => $.evolve({ open: false }),
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    PickedValue: ($, { value }) => $.emit(SearchSelectEvents.Picked({ value })),
  },
  view: (h, { open, query }) => {
    const { empty, items, label, popupLabel, search, shown, value } = h.props;
    const hints = new Map(items.map((item) => [item.value, item.hint]));

    return Combobox(h, {
      props: {
        open,
        inputValue: query,
        value,
        items: items.map(plain),
        filteredItems: choicesMatching(items, query).map(plain),
        autoHighlight: true,
        inputInPopup: true,
        sideOffset: 4,
        align: "start",
      },
      onEmit: {
        RequestedOpen: () => SearchSelectMessage.RequestedOpen(),
        RequestedClose: () => SearchSelectMessage.RequestedClose(),
        RequestedInputValue: ({ inputValue, reason }) =>
          reason === "item-press"
            ? undefined
            : SearchSelectMessage.UpdatedQuery({ query: inputValue }),
        Picked: (event) =>
          isText(event.value) ? SearchSelectMessage.PickedValue({ value: event.value }) : undefined,
        Highlighted: constUndefined,
        Settled: constUndefined,
      },
      view: (combobox) =>
        h.div.class("contents").children(
          combobox
            .trigger(h.button.class(buttonClass({ variant: "outline", class: "max-w-64" })))
            .attrs({ "aria-label": label, "data-slot": "combobox-trigger" })
            .children(h.span.class("truncate").children(shown), Icon(h, ChevronDown)),
          combobox.positioner(h.div.class(layerClass("select-none"))).children(
            combobox
              .popup(
                h.div.class(
                  cn(
                    PANEL,
                    FADE,
                    "max-h-[min(var(--available-height),23rem)] w-72 min-w-(--anchor-width) max-w-(--available-width) flex-col text-foreground",
                  ),
                ),
              )
              .attrs({ "aria-label": popupLabel, "data-slot": "combobox-popup" })
              .children(
                h.div.class("border-b p-2").children(
                  h.div.class("relative w-full text-foreground").children(
                    h.div
                      .class(
                        "pointer-events-none absolute inset-y-0 start-px z-10 flex items-center ps-[calc(--spacing(3)-1px)] opacity-80 [&_svg]:-mx-0.5 [&_svg]:size-4.5 sm:[&_svg]:size-4",
                      )
                      .attr("aria-hidden", "true")
                      .children(Icon(h, Search)),
                    h.span
                      .class(inputFrameClass())
                      .attr("data-slot", "input-control")
                      .children(
                        combobox
                          .input(
                            h.input.class(
                              cn(
                                inputClass(),
                                "ps-[calc(--spacing(8.5)-1px)] sm:ps-[calc(--spacing(8)-1px)]",
                              ),
                            ),
                          )
                          .attrs({ "aria-label": search, placeholder: search }),
                      ),
                  ),
                ),
                combobox
                  .empty(
                    h.div.class(
                      "not-empty:p-2 text-center text-base text-muted-foreground sm:text-sm",
                    ),
                  )
                  .children(combobox.items.length === 0 ? empty : null),
                ScrollArea(h, { class: "h-auto", contain: true, fade: true }).children(
                  combobox
                    .list(h.div.class("not-empty:scroll-py-1 not-empty:px-1 not-empty:py-1"))
                    .children(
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
                                    "grid min-h-8 cursor-default grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
                                  ),
                                  value: item.value,
                                })
                                .children(
                                  h.span
                                    .class("col-start-1")
                                    .children(item.value === value ? Tick(h) : null),
                                  h.div
                                    .class("wrap-anywhere col-start-2 min-w-0")
                                    .children(
                                      h.span
                                        .class("flex items-baseline gap-2")
                                        .children(
                                          h.span.class("min-w-0 truncate").children(item.label),
                                          hints.get(item.value) === undefined
                                            ? null
                                            : h.span
                                                .class(
                                                  "ms-auto shrink-0 text-xs text-muted-foreground",
                                                )
                                                .children(hints.get(item.value) ?? ""),
                                        ),
                                    ),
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
