import { Predicate } from "effect";
import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Autocomplete, Combobox } from "effect/ui/kit";

type ListParts =
  | Component.Headless.Parts<typeof Autocomplete>
  | Component.Headless.Parts<typeof Combobox>;

type ListItem = ListParts["groups"][number]["items"][number];

interface ItemLook<M> {
  readonly class: string | ((item: ListItem) => string);
  readonly grid?: boolean;
  readonly children: (item: ListItem) => View.Children<M, never>;
}

export const GroupedItems = <M>(h: Html.H<M>, parts: ListParts, look: ItemLook<M>) =>
  parts.groups.map((group) =>
    parts
      .group({
        element: h.div.class("[[role=group]+&]:mt-1.5"),
        group: group.key ?? "",
      })
      .children(
        group.key === undefined || group.key === ""
          ? null
          : parts
              .groupLabel({
                element: h.div.class("px-2 py-1.5 font-medium text-muted-foreground text-xs"),
                group: group.key,
              })
              .children(group.key),
        group.rows.flatMap((row) => {
          const cells = row.map((item) =>
            parts
              .item({
                element: h.div.class(
                  Predicate.isFunction(look.class) ? look.class(item) : look.class,
                ),
                value: item.value,
              })
              .children(look.children(item)),
          );
          return look.grid === true
            ? [
                parts
                  .row(h.div.class("flex items-center"))
                  .key(row.map(({ value }) => value).join(" "))
                  .children(cells),
              ]
            : cells;
        }),
      ),
  );
