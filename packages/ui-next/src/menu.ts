import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { Component, View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Menu as KitMenu } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { Icon, IconSchema, Tick } from "./icon.ts";
import { layerClass, PANEL } from "./layer.ts";
import { POPUP_ROOT } from "./return-focus.ts";
import { ScrollArea } from "./scroll-area.ts";

const MenuAlignSchema = Schema.Literals(["start", "center", "end"]);

type MenuAlign = typeof MenuAlignSchema.Type;

const MenuStateMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  Picked: { value: Schema.String },
});

const MenuStateEvents = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const MenuState = Html.component({
  name: "MenuState",
  props: Schema.Struct({
    align: MenuAlignSchema,
    disabled: Schema.Boolean,
    modal: Schema.Boolean,
    items: Schema.Array(
      Schema.Struct({
        value: Schema.String,
        label: Schema.String,
        disabled: Schema.optional(Schema.Boolean),
        checked: Schema.optional(Schema.Boolean),
      }),
    ),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: MenuStateMessage,
  events: MenuStateEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    Picked: ($, { value }) => $.emit(MenuStateEvents.Picked({ value })),
  },
  parts: (p, model) =>
    p.child(KitMenu, {
      props: { ...p.props, sideOffset: 4, open: model.open },
      onEmit: {
        RequestedOpen: () => MenuStateMessage.RequestedOpen(),
        RequestedClose: () => MenuStateMessage.RequestedClose(),
        Picked: ({ value }) => MenuStateMessage.Picked({ value }),
        Highlighted: constUndefined,
        RequestedQuery: constUndefined,
        Settled: constUndefined,
      },
      parts: (menu) => menu,
    }),
});

type MenuParts = Component.Headless.Parts<typeof MenuState>;

export const MenuEntrySchema = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  kind: Schema.optional(Schema.Literals(["action", "radio", "check", "link"])),
  checked: Schema.optional(Schema.Boolean),
  icon: Schema.optional(IconSchema),
  title: Schema.optional(Schema.String),
  hint: Schema.optional(Schema.String),
  hintTone: Schema.optional(Schema.Literals(["plain", "negative", "shortcut"])),
  warning: Schema.optional(Schema.String),
  href: Schema.optional(Schema.String),
  danger: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  keepsOpen: Schema.optional(Schema.Boolean),
});

export type MenuEntry = typeof MenuEntrySchema.Type;

export interface MenuGroup {
  readonly id: string;
  readonly label?: string;
  readonly separated?: boolean;
  readonly items: readonly MenuEntry[];
}

const ACTION =
  "flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 text-base text-foreground outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-inset:ps-8 data-[variant=destructive]:text-destructive-foreground data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&>svg:not([class*='opacity-'])]:opacity-80 [&>svg:not([class*='size-'])]:size-4.5 sm:[&>svg:not([class*='size-'])]:size-4 [&>svg]:pointer-events-none [&>svg]:-mx-0.5 [&>svg]:shrink-0";

const CHECKED =
  "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-default grid-cols-[.75rem_1fr] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base text-foreground outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 sm:grid-cols-[.75rem_1fr]";

const HINT_TONES = {
  plain: "text-xs tabular-nums",
  negative: "text-xs tabular-nums text-destructive-foreground",
  shortcut: "font-medium text-muted-foreground/72 text-xs tracking-widest",
};

const hint = <M>(h: Html.H<M>, item: MenuEntry) =>
  item.hint === undefined
    ? null
    : h.span.class(cn("ms-auto ps-4", HINT_TONES[item.hintTone ?? "plain"])).children(item.hint);

const row = <M>(h: Html.H<M>, menu: MenuParts, item: MenuEntry) => {
  if (item.kind === "radio" || item.kind === "check") {
    const element = h.div.class(CHECKED).attr("data-slot", `menu-${item.kind}-item`);

    const content = [
      h.span.class("col-start-1 -ms-0.5").children(item.checked === true ? Tick(h) : null),
      h.span
        .class("col-start-2 flex w-full min-w-0 items-baseline gap-2")
        .children(
          h.span.class("min-w-0 truncate").children(item.label),
          item.warning === undefined
            ? null
            : h.span
                .class("size-1.5 shrink-0 self-center rounded-full bg-warning")
                .attr("title", item.warning)
                .children(h.span.class("sr-only").children(item.warning)),
          hint(h, item),
        ),
    ];

    return item.kind === "radio"
      ? menu
          .radioItem({ element, value: item.value, closeOnClick: item.keepsOpen !== true })
          .children(content)
      : menu.checkboxItem({ element, value: item.value }).children(content);
  }

  const content = [
    item.icon === undefined ? null : Icon(h, item.icon),
    h.span.class("min-w-0 truncate").children(item.label),
    hint(h, item),
  ];

  return item.href === undefined
    ? menu
        .item({
          element: h.div.class(ACTION),
          value: item.value,
          closeOnClick: item.keepsOpen !== true,
        })
        .attrs({
          "data-slot": "menu-item",
          "data-variant": item.danger === true ? "destructive" : "default",
          title: item.title,
        })
        .children(content)
    : menu
        .linkItem({
          element: h.a.class(ACTION).attr("href", item.href),
          value: item.value,
          closeOnClick: true,
        })
        .attr("data-slot", "menu-item")
        .children(content);
};

export interface MenuOptions<M, R> {
  readonly key: string;
  readonly groups: readonly MenuGroup[];
  readonly align?: MenuAlign;
  readonly disabled?: boolean;
  readonly modal?: boolean;
  readonly class?: string;
  readonly onPick: (value: string) => M | undefined;
  readonly trigger: (trigger: MenuParts["trigger"]) => View.Content<M, R>;
}

export const Menu = <M, R>(h: Html.H<M>, options: MenuOptions<M, R>) => {
  const items = options.groups.flatMap((group) => group.items);

  return MenuState(h, {
    key: options.key,
    props: {
      align: options.align ?? "center",
      disabled: options.disabled === true,
      modal: options.modal !== false,
      items: items.map(({ checked, disabled, label, value }) => ({
        value,
        label,
        checked,
        disabled,
      })),
    },
    onEmit: { Picked: ({ value }) => options.onPick(value) },
    view: (menu) =>
      h.div
        .class("contents")
        .attr("data-slot", POPUP_ROOT)
        .children(
          options.trigger(menu.trigger),
          menu.mounted
            ? menu
                .positioner(h.div.class(layerClass()))
                .attr("data-slot", "menu-positioner")
                .children(
                  menu
                    .popup(h.div.class(cn(PANEL, "min-w-32", options.class)))
                    .attr("data-slot", "menu-popup")
                    .children(
                      ScrollArea(h, { class: "h-auto max-h-(--available-height) w-full" }).children(
                        h.div.class("p-1").children(
                          options.groups.map((group) =>
                            h.div.key(group.id).children(
                              group.separated === true
                                ? menu.separator(h.div.class("mx-2 my-1 h-px bg-border"))
                                : null,
                              (group.items.some(({ kind }) => kind === "radio")
                                ? menu.radioGroup(h.div)
                                : h.div
                              ).children(
                                group.label === undefined
                                  ? null
                                  : h.div
                                      .class(
                                        "px-2 py-1.5 font-medium text-muted-foreground text-xs",
                                      )
                                      .attr("data-slot", "menu-label")
                                      .children(group.label),
                                group.items.map((item) => row(h, menu, item)),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                )
            : null,
        ),
  });
};
