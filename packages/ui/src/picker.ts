import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete, makeAutocompleteFilter } from "effect/ui/kit";
import { ChoiceSchema, exactMatch, indent, labelOf } from "./choice.ts";
import { cn } from "./cn.ts";
import { GroupedItems } from "./grouped-items.ts";
import { Icon, IconSchema } from "./icon.ts";
import { cellClass, Input, inputClass } from "./input.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { onceLeft } from "./leaving.ts";
import { PassEscapeOn } from "./pass-escape.ts";
import { ScrollArea } from "./scroll-area.ts";
import { SelectOnFocus } from "./select-on-focus.ts";

const PickerItemSchema = Schema.Struct({
  ...ChoiceSchema.fields,
  hint: Schema.optional(Schema.String),
  icon: Schema.optional(IconSchema),
  row: Schema.optional(Schema.Finite),
  iconOnly: Schema.optional(Schema.Boolean),
  stays: Schema.optional(Schema.Boolean),
});

export type PickerItem = typeof PickerItemSchema.Type;

const PickerMessage = UiSchema.TaggedEnum({
  RequestedOpen: { typing: Schema.Boolean },
  RequestedClose: { picking: Schema.Boolean },
  Typed: { text: Schema.String },
  PickedItem: { value: Schema.String },
  PressedEscape: {},
});

export const PickerEvents = UiSchema.TaggedEnum({
  Updated: { value: Schema.String, item: Schema.NullOr(Schema.String) },
});

const fields = {
  label: Schema.String,
  placeholder: Schema.optional(Schema.String),
  autofocus: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  cell: Schema.optional(Schema.Boolean),
  icon: Schema.optional(IconSchema),
  class: Schema.optional(Schema.String),
};

const ITEM =
  "flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm";

const typedFilter = makeAutocompleteFilter();

export const Picker = Html.component({
  name: "Picker",
  props: Schema.Struct({
    ...fields,
    items: Schema.Array(PickerItemSchema),
    value: Schema.String,
    found: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ open: Schema.Boolean, typing: Schema.Boolean, staying: Schema.Boolean }),
  message: PickerMessage,
  events: PickerEvents,
  slots: ["footer"],
  restore: false,
}).make({
  init: () => ({ open: false, typing: false, staying: false }),
  update: {
    RequestedOpen: ($, { typing }) => $.set({ open: true, typing, staying: false }),
    RequestedClose: ($, { picking }) =>
      picking && $.model.staying ? $.evolve({ staying: false }) : $.evolve({ open: false }),
    Typed: ($, { text }) =>
      $.evolve({ typing: true }).emit(PickerEvents.Updated({ value: text, item: null })),
    PickedItem: ($, { value }) => {
      const item = $.props.items.find((each) => each.value === value);
      return item === undefined
        ? $.model
        : $.evolve({ staying: item.stays === true }).emit(
            PickerEvents.Updated({ value: item.label, item: value }),
          );
    },
    PressedEscape: ($) => $.run(PassEscapeOn.make()),
  },
  view: (h, model) => {
    const { found, icon, value } = h.props;
    const cell = h.props.cell === true;
    const choices = new Map(h.props.items.map((item) => [item.value, item]));
    const items = h.props.items.map((item) => ({
      value: item.value,
      label: item.value,
      group: item.group,
      row: item.row,
    }));
    const shown =
      found === true || !model.typing
        ? items
        : items.filter((item) =>
            typedFilter.contains(choices.get(item.value)?.label ?? "", value.trim()),
          );
    const grid = h.props.items.some(({ row }) => row !== undefined);
    const control = h.input.class(
      cell
        ? cellClass(
            cn(
              icon !== undefined && "ps-5.5 text-xs placeholder:text-muted-foreground",
              h.props.class,
            ),
          )
        : inputClass(),
    );
    return Autocomplete(h, {
      props: {
        open: model.open,
        value,
        items,
        filteredItems: shown,
        grid,
        autoHighlight: true,
        openOnInputClick: true,
        disabled: h.props.disabled === true,
        sideOffset: 4,
        align: "start",
      },
      onEmit: {
        RequestedOpen: ({ reason }) =>
          PickerMessage.RequestedOpen({ typing: reason === "input-change" }),
        RequestedClose: ({ reason }) =>
          PickerMessage.RequestedClose({ picking: reason === "item-press" }),
        Updated: ({ reason, value: text }) => {
          if (reason === "escape-key") {
            return PickerMessage.PressedEscape();
          }
          return reason === "item-press"
            ? PickerMessage.PickedItem({ value: text })
            : PickerMessage.Typed({ text });
        },
        Highlighted: constUndefined,
        Settled: constUndefined,
      },
      view: (autocomplete) => {
        const field = autocomplete.input(cell ? control.onMount(SelectOnFocus()) : control).attrs({
          "aria-label": h.props.label,
          "data-slot": cell ? "cell" : "autocomplete-input",
          autofocus: h.props.autofocus === true ? "" : undefined,
          placeholder: h.props.placeholder,
        });
        return autocomplete
          .inputGroup(
            h.div
              .class("relative w-full text-foreground has-disabled:opacity-64")
              .attr("data-escape-from", ""),
          )
          .children(
            cell && icon !== undefined
              ? Icon(
                  h,
                  icon,
                  "pointer-events-none absolute start-1.5 top-1/2 size-3.5 -translate-y-1/2 opacity-60",
                )
              : null,
            cell ? field : Input(h, field, h.props.class),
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
                      GroupedItems(h, autocomplete, {
                        grid,
                        class: (item) =>
                          cn(ITEM, choices.get(item.value)?.iconOnly !== true && "min-w-0 flex-1"),
                        children: (item) => {
                          const choice = choices.get(item.value);
                          return choice === undefined
                            ? []
                            : [
                                choice.icon === undefined
                                  ? null
                                  : Icon(h, choice.icon, "size-3.5 shrink-0 text-muted-foreground"),
                                h.span
                                  .class(
                                    choice.iconOnly === true
                                      ? "sr-only"
                                      : "min-w-0 flex-1 truncate",
                                  )
                                  .style(indent(choice.depth))
                                  .children(choice.label),
                                choice.hint === undefined
                                  ? null
                                  : h.span
                                      .class("shrink-0 text-2xs text-muted-foreground")
                                      .children(choice.hint),
                              ];
                        },
                      }),
                    ),
                  ),
                  h.slots.footer,
                ),
            ),
          );
      },
    });
  },
});

const NONE = "";

const ChoicePickerMessage = UiSchema.TaggedEnum({
  UpdatedText: { text: Schema.String, item: Schema.NullOr(Schema.String) },
  LeftPicker: {},
});

export const ChoicePickerEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const ChoicePicker = Html.component({
  name: "ChoicePicker",
  props: Schema.Struct({
    ...fields,
    items: Schema.Array(ChoiceSchema),
    value: Schema.NullOr(Schema.String),
    none: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: ChoicePickerMessage,
  events: ChoicePickerEvents,
  restore: false,
}).make({
  init: () => ({ typed: null }),
  update: {
    LeftPicker: ($) => {
      const { typed } = $.model;
      const { cell, items, value } = $.props;
      const left = $.evolve({ typed: null });
      if (cell !== true || typed === null) {
        return left;
      }
      const named = typed.trim() === "" ? null : exactMatch(items, typed)?.value;
      return named === undefined || named === value
        ? left
        : left.emit(ChoicePickerEvents.Picked({ value: named }));
    },
    UpdatedText: ($, { item, text }) => {
      const { cell, items } = $.props;
      if (item !== null) {
        return $.evolve({ typed: null }).emit(
          ChoicePickerEvents.Picked({ value: item === NONE ? null : item }),
        );
      }
      const next = $.evolve({ typed: text });
      if (cell === true) {
        return next;
      }
      const match = exactMatch(items, text);
      if (match !== undefined) {
        return next.emit(ChoicePickerEvents.Picked({ value: match.value }));
      }
      return text.trim() === "" ? next.emit(ChoicePickerEvents.Picked({ value: null })) : next;
    },
  },
  view: (h, model) => {
    const { items, none, value, ...shared } = h.props;
    return h.div.on("focusout", onceLeft(ChoicePickerMessage.LeftPicker())).children(
      Picker(h, {
        props: {
          ...shared,
          items:
            none === undefined || value === null ? items : [{ value: NONE, label: none }, ...items],
          value: model.typed ?? labelOf(items, value) ?? "",
        },
        onEmit: {
          Updated: (event) =>
            ChoicePickerMessage.UpdatedText({ text: event.value, item: event.item }),
        },
      }),
    );
  },
});
