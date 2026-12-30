import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { indent } from "@reeve/ui-next/choice";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown, Search } from "@reeve/ui-next/icons";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import {
  chosen,
  facetCount,
  FacetGroupSchema,
  FacetValueSchema,
  matchingGroups,
} from "./facet-values.ts";
import type { FacetGroup } from "./facet-values.ts";
import { RoveRows } from "./services/RoveRows.ts";

const FacetPanelMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ToggledGroup: { group: Schema.String, open: Schema.Boolean },
  ToggledOption: { group: Schema.String, option: Schema.String, on: Schema.Boolean },
});

export const FacetPanelEvents = UiSchema.TaggedEnum({
  Changed: { group: Schema.String, values: Schema.Array(Schema.String) },
});

export const FacetPanel = Html.component({
  name: "FacetPanel",
  props: Schema.Struct({
    groups: Schema.Array(FacetGroupSchema),
    value: FacetValueSchema,
  }),
  model: Schema.Struct({ query: Schema.String, open: Schema.Array(Schema.String) }),
  message: FacetPanelMessage,
  events: FacetPanelEvents,
}).make({
  init: ($) => {
    const { groups, value } = $.props;

    return {
      query: "",
      open: groups.flatMap(({ id }, index) =>
        chosen(value, id) !== undefined || (index === 0 && facetCount(value) === 0) ? [id] : [],
      ),
    };
  },
  update: {
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ToggledGroup: ($, { group, open }) =>
      $.evolve({ open: (ids) => (open ? [...ids, group] : ids.filter((id) => id !== group)) }),
    ToggledOption: ($, { group, on, option }) => {
      const others = ($.props.value[group] ?? []).filter((each) => each !== option);

      return $.emit(FacetPanelEvents.Changed({ group, values: on ? [...others, option] : others }));
    },
  },
  view: (h, model) => {
    const { groups, value } = h.props;
    const flat = groups.length === 1;
    const searching = model.query.trim() !== "";
    const visible = matchingGroups(groups, model.query);
    const what = flat ? (groups[0]?.label.toLowerCase() ?? "") : "filters";

    const optionsOf = (group: FacetGroup) =>
      h.div.class("grid gap-px").children(
        group.options.map((option) => {
          const on = value[group.id]?.includes(option.value) === true;

          return h.label
            .key(option.value)
            .class(
              "flex h-7 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] hover:bg-accent has-focus-visible:bg-accent",
            )
            .children(
              Checkbox(h, {
                key: `${group.id}:${option.value}`,
                checked: on,
                data: { "data-facet-row": "" },
                onToggle: (next) =>
                  FacetPanelMessage.ToggledOption({
                    group: group.id,
                    option: option.value,
                    on: next,
                  }),
              }),
              h.span
                .class(cn("min-w-0 flex-1 truncate", on && "font-medium"))
                .style(searching ? {} : indent(option.depth))
                .children(
                  option.label,
                  searching && option.hint !== undefined
                    ? h.span.class("ms-1.5 text-xs text-muted-foreground").children(option.hint)
                    : null,
                ),
              option.count === undefined
                ? null
                : h.span
                    .class("text-xs text-muted-foreground tabular-nums")
                    .children(String(option.count)),
            );
        }),
      );

    const section = (group: FacetGroup) => {
      const expanded = searching || model.open.includes(group.id);
      const count = value[group.id]?.length ?? 0;
      const panelId = h.id(`panel-${group.id}`);

      return h.div
        .key(group.id)
        .class("not-first:mt-0.5")
        .children(
          h.button
            .class(
              "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent",
            )
            .attrs({
              type: "button",
              "data-facet-row": "",
              "aria-controls": panelId,
              "aria-expanded": expanded ? "true" : "false",
            })
            .on("click", FacetPanelMessage.ToggledGroup({ group: group.id, open: !expanded }))
            .children(
              Icon(
                h,
                ChevronDown,
                cn("size-4 text-muted-foreground transition-transform", !expanded && "-rotate-90"),
              ),
              h.span.class("flex-1").children(group.label),
              count === 0
                ? null
                : h.span
                    .class(
                      "rounded-full bg-accent px-1.5 text-[11px] text-muted-foreground tabular-nums",
                    )
                    .children(String(count)),
            ),
          expanded
            ? h.fieldset
                .id(panelId)
                .class("animate-in fade-in-0 slide-in-from-top-1 ps-6 pb-1 duration-150")
                .attr("aria-label", group.label)
                .children(optionsOf(group))
            : null,
        );
    };

    return h.fieldset
      .class("flex min-w-0 flex-1 flex-col")
      .attr("aria-label", "Filters")
      .onMount(RoveRows())
      .children(
        h.label.class("flex shrink-0 items-center gap-2 border-b px-3").children(
          Icon(h, Search, "size-4 shrink-0 text-muted-foreground"),
          h.input
            .class(
              "h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/72",
            )
            .attrs({
              autofocus: "",
              "data-facet-row": "",
              "aria-label": `Search ${what}`,
              placeholder: `Search ${what}…`,
            })
            .value(model.query)
            .on("input", ({ value: query }) => FacetPanelMessage.UpdatedQuery({ query })),
        ),
        ScrollArea(h, { class: "h-auto max-h-80" }).children(
          h.div.class("p-1.5").children(
            visible.length === 0
              ? h.p
                  .class("px-3 py-6 text-center text-sm text-muted-foreground")
                  .children(`Nothing matches “${model.query}”.`)
              : null,
            visible.map((group) =>
              flat ? h.div.key(group.id).children(optionsOf(group)) : section(group),
            ),
          ),
        ),
      );
  },
});
