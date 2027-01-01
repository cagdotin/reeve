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
  "relative inline-flex min-h-9 w-full min-w-36 select-none items-center justify-between gap-2 rounded-lg border border-input bg-background not-dark:bg-clip-padding px-[calc(--spacing(3)-1px)] text-left text-base text-foreground shadow-xs outline-none ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 focus-visible:border-ring focus-visible:ring-[3px] aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/16 data-disabled:pointer-events-none data-disabled:opacity-64 sm:min-h-8 sm:text-sm dark:bg-input/32 dark:aria-invalid:ring-destructive/24 dark:not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [[data-disabled],:focus-visible,[aria-invalid],[data-pressed]]:shadow-none";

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

const SelectBoxMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  PickedItems: { values: Schema.Array(Schema.String) },
});

const SelectBoxEvents = UiSchema.TaggedEnum({ Picked: { values: Schema.Array(Schema.String) } });

const isText = Schema.is(Schema.String);

const isTexts = Schema.is(Schema.Array(Schema.String));

const look = {
  label: Schema.optionalKey(Schema.String),
  placeholder: Schema.optionalKey(Schema.String),
  disabled: Schema.optionalKey(Schema.Boolean),
  class: Schema.optionalKey(Schema.String),
  icon: Schema.optionalKey(IconSchema),
  shown: Schema.optionalKey(Schema.Struct({ text: Schema.String, class: Schema.String })),
};

const LookSchema = Schema.Struct(look);

const SelectBox = Html.component({
  name: "SelectBox",
  props: Schema.Struct({
    ...look,
    items: Schema.Array(ChoiceSchema),
    leading: Schema.optional(ChoiceSchema),
    value: Schema.Array(Schema.String),
    multiple: Schema.Boolean,
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SelectBoxMessage,
  events: SelectBoxEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    PickedItems: ($, { values }) => $.emit(SelectBoxEvents.Picked({ values })),
  },
  view: (h, model) => {
    const { icon, items, label, leading, multiple, placeholder, shown, value } = h.props;
    const all = leading === undefined ? items : [leading, ...items];
    const [only = null] = value;
    return KitSelect(h, {
      props: {
        open: model.open,
        multiple,
        value: multiple ? value : only,
        items: all.map((item) => ({ value: item.value, label: item.label })),
        disabled: h.props.disabled === true,
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: () => SelectBoxMessage.RequestedOpen(),
        RequestedClose: () => SelectBoxMessage.RequestedClose(),
        Picked: ({ value: picked }) => {
          if (isTexts(picked)) {
            return SelectBoxMessage.PickedItems({ values: picked });
          }
          return isText(picked) ? SelectBoxMessage.PickedItems({ values: [picked] }) : undefined;
        },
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
              h.span.class("col-start-1").children(value.includes(item.value) ? Tick(h) : null),
              select.itemText(h.div.class("wrap-anywhere col-start-2 min-w-0")).children(
                h.span
                  .class(multiple ? "" : "truncate")
                  .style(indent(item.depth))
                  .children(item.label),
              ),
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
                        cn("flex-1 truncate", value.length === 0 && "text-muted-foreground"),
                      ),
                    )
                    .children(value.length === 0 || multiple ? (placeholder ?? "") : null)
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

type Look = typeof LookSchema.Type;

export const cellSelectClass = (className?: string) =>
  cn(
    "h-8 min-h-8 min-w-0 gap-1 border-transparent bg-transparent px-1.5 text-xs shadow-none not-dark:bg-transparent hover:border-input dark:bg-transparent before:hidden sm:h-6 sm:min-h-6 sm:text-xs *:data-[slot=select-icon]:opacity-0 hover:*:data-[slot=select-icon]:opacity-100 focus-visible:*:data-[slot=select-icon]:opacity-100 data-popup-open:*:data-[slot=select-icon]:opacity-100",
    className,
  );

interface ChoiceSelectOptions<M, V extends string> extends Look {
  readonly key?: string;
  readonly items: readonly (Choice & { readonly value: V })[];
  readonly leading?: Choice & { readonly value: V };
  readonly value: string | null;
  readonly onPick: (value: V) => M | undefined;
}

export const ChoiceSelect = <M, V extends string>(
  h: Html.H<M>,
  { items, key, leading, onPick, value, ...rest }: ChoiceSelectOptions<M, V>,
) =>
  SelectBox(h, {
    key,
    props: { ...rest, items, leading, multiple: false, value: value === null ? [] : [value] },
    onEmit: {
      Picked: ({ values }) => {
        const picked = [...(leading === undefined ? [] : [leading]), ...items].find((item) =>
          values.includes(item.value),
        );
        return picked === undefined ? undefined : onPick(picked.value);
      },
    },
  });

interface ChoicesSelectOptions<M> extends Pick<Look, "class" | "label"> {
  readonly key: string;
  readonly items: readonly Choice[];
  readonly value: readonly string[];
  readonly none: string;
  readonly onPick: (values: readonly string[]) => M;
}

const NAMED = 2;

export const ChoicesSelect = <M>(
  h: Html.H<M>,
  { items, key, none, onPick, value, ...rest }: ChoicesSelectOptions<M>,
) => {
  const names =
    value.length > NAMED
      ? `${value.length} selected`
      : value.map((each) => labelOf(items, each) ?? each).join(", ");
  return SelectBox(h, {
    key,
    props: { ...rest, items, value, multiple: true, placeholder: names === "" ? none : names },
    onEmit: { Picked: ({ values }) => onPick(values) },
  });
};
