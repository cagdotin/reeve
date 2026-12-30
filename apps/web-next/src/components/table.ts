import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowDown, ArrowUp, Ellipsis, Search, X } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { Menu } from "@reeve/ui-next/menu";
import type { MenuGroup } from "@reeve/ui-next/menu";
import type { Sort } from "./insights.ts";

export const TableHeader = <M>(h: Html.H<M>) =>
  h.div.class("flex h-8 items-center gap-2 border-b px-3 text-xs text-muted-foreground");

export interface TableRowOptions<M, C> {
  readonly key: string;
  readonly class?: string | undefined;
  readonly onOpen?: M;
  readonly children: C;
}

export const TableRow = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { children, class: className, key, onOpen }: TableRowOptions<M, C>,
) =>
  h.div
    .key(key)
    .class(
      cn(
        "group/row relative isolate flex h-9 items-center gap-2 border-b px-3 text-[13px] hover:bg-muted/40",
        onOpen !== undefined && "cursor-pointer",
        className,
      ),
    )
    .children(
      onOpen === undefined
        ? null
        : h.button
            .class("absolute inset-0 -z-10 cursor-pointer")
            .attrs({ type: "button", tabindex: "-1", "aria-hidden": "true" })
            .on("click", onOpen),
      ...children,
    );

export const TableSection = <M>(h: Html.H<M>) =>
  h.div.class("flex h-7 items-center border-b px-3 text-xs text-muted-foreground");

export const TableEmpty = <M>(h: Html.H<M>, text: string) =>
  h.p.class("p-10 text-center text-sm text-muted-foreground").children(text);

export interface RowMenuOptions<M> {
  readonly key: string;
  readonly label: string;
  readonly groups: readonly MenuGroup[];
  readonly onPick: (value: string) => M | undefined;
}

export const RowMenu = <M>(h: Html.H<M>, options: RowMenuOptions<M>) =>
  Menu(h, {
    key: options.key,
    align: "end",
    groups: options.groups,
    onPick: options.onPick,
    trigger: (trigger) =>
      trigger({
        element: Button(h, {
          variant: "ghost",
          size: "icon-xs",
          class:
            "text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 max-md:opacity-100",
        })
          .attr("aria-label", options.label)
          .children(Icon(h, Ellipsis, "size-3.5")),
      }),
  });

export interface SortHeaderOptions<M, Key extends string> {
  readonly column: Key;
  readonly label: string;
  readonly title?: string;
  readonly sort: Sort<Key>;
  readonly onSort: (key: Key) => M;
  readonly end?: boolean;
}

export const SortHeader = <M, Key extends string>(
  h: Html.H<M>,
  { column, end = false, label, onSort, sort, title }: SortHeaderOptions<M, Key>,
) => {
  const active = sort.key === column;

  return h.button
    .class(
      cn(
        "inline-flex cursor-pointer items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        end && "flex-row-reverse",
        active && "font-medium text-foreground",
      ),
    )
    .attrs({
      type: "button",
      "aria-label": `Sort by ${title ?? label}`,
      "aria-pressed": active ? "true" : "false",
      title,
    })
    .on("click", onSort(column))
    .children(label, active ? Icon(h, sort.descending ? ArrowDown : ArrowUp, "size-3") : null);
};

export const TableToolbar = <M>(h: Html.H<M>) =>
  h.div.class("flex min-h-11 flex-wrap items-center gap-1.5 border-b px-3 py-1.5");

export interface TableSearchOptions<M> {
  readonly label: string;
  readonly query: string;
  readonly onQuery: (query: string) => M;
}

export const TableSearch = <M>(h: Html.H<M>, options: TableSearchOptions<M>) =>
  h.div.class("relative w-64 shrink-0 @max-md:w-40 max-md:w-full max-md:basis-full").children(
    Icon(
      h,
      Search,
      "pointer-events-none absolute start-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground",
    ),
    TextInput(h, {
      type: "search",
      label: options.label,
      placeholder: "Search",
      class: "*:data-[slot=input]:ps-8",
      value: options.query,
      onUpdate: options.onQuery,
    }),
  );

export const TableFilterActions = <M>(h: Html.H<M>) =>
  h.div.class("ms-auto flex flex-wrap items-center justify-end gap-1.5 max-md:ms-0");

export interface FilterChipOptions<M> {
  readonly label: string;
  readonly clearLabel: string;
  readonly onClear: M;
}

export const FilterChip = <M>(h: Html.H<M>, options: FilterChipOptions<M>) =>
  Button(h, { variant: "outline" })
    .key(options.clearLabel)
    .attr("aria-label", options.clearLabel)
    .on("click", options.onClear)
    .children(options.label, Icon(h, X));

export interface FilterBarOptions<M, C, R> {
  readonly testId: string;
  readonly search: string;
  readonly query: string;
  readonly onQuery: (query: string) => M;
  readonly shown: number;
  readonly total: number;
  readonly filters: C;
  readonly range?: View.Content<M, R>;
  readonly head: View.Content<M>;
}

export const FilterBar = <M, C extends View.Children<M>, R = never>(
  h: Html.H<M>,
  options: FilterBarOptions<M, C, R>,
) =>
  h.div
    .key("filter-bar")
    .class("sticky top-(--sticky-top) z-20 bg-background")
    .attr("data-testid", options.testId)
    .children(
      TableToolbar(h).children(
        TableSearch(h, {
          label: options.search,
          query: options.query,
          onQuery: options.onQuery,
        }),
        TableFilterActions(h).children(
          ...options.filters,
          h.span
            .class("text-xs text-muted-foreground tabular-nums")
            .children(`${options.shown} of ${options.total}`),
          options.range ?? null,
        ),
      ),
      options.head,
    );
