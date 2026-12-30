import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ListFilter, X } from "@reeve/ui-next/icons";
import { Popover } from "@reeve/ui-next/popover";
import {
  chosen,
  FacetGroupSchema,
  FacetValueSchema,
  labelsOf,
  summaryOf,
  withFacet,
} from "./facet-values.ts";
import { FacetPanel } from "./FacetPanel.ts";

const FacetsMessage = UiSchema.TaggedEnum({
  Changed: { group: Schema.String, values: Schema.Array(Schema.String) },
  ClickedClear: {},
});

export const FacetsEvents = UiSchema.TaggedEnum({ Changed: { value: FacetValueSchema } });

const ENTERS = "animate-in fade-in-0 zoom-in-95 duration-150";

export const Facets = Html.component({
  name: "Facets",
  props: Schema.Struct({
    groups: Schema.Array(FacetGroupSchema),
    value: FacetValueSchema,
  }),
  model: Schema.Null,
  message: FacetsMessage,
  events: FacetsEvents,
}).make({
  init: () => null,
  update: {
    Changed: ($, { group, values }) =>
      $.emit(FacetsEvents.Changed({ value: withFacet($.props.value, group, values) })),
    ClickedClear: ($) => {
      const { groups, value } = $.props;

      return $.emit(
        FacetsEvents.Changed({
          value: Object.fromEntries(
            Object.entries(value).filter(([key]) => !groups.some(({ id }) => id === key)),
          ),
        }),
      );
    },
  },
  view: (h) => {
    const { groups, value } = h.props;

    const chips = groups.flatMap((group) => {
      const values = chosen(value, group.id);

      return values === undefined ? [] : [{ group, labels: labelsOf(group, values) }];
    });

    const total = chips.reduce((sum, { labels }) => sum + labels.length, 0);

    return h.div.class("contents").children(
      Popover(h, {
        key: "filters",
        align: "start",
        class: "max-h-(--available-height) w-72 overflow-y-auto",
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: total > 0 ? "outline" : "ghost" }).children(
              Icon(h, ListFilter),
              "Filter",
              total === 0
                ? null
                : h.span
                    .class(
                      "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground tabular-nums",
                    )
                    .children(String(total)),
            ),
          }),
        children: () => [
          FacetPanel(h, {
            props: { groups, value },
            onEmit: { Changed: (event) => FacetsMessage.Changed(event) },
          }),
        ],
      }),
      chips.map(({ group, labels }) =>
        h.span
          .key(group.id)
          .class(
            `${ENTERS} inline-flex h-8 max-w-72 items-center gap-1 rounded-lg border border-input bg-popover ps-2.5 pe-1 text-sm shadow-xs/5 not-dark:bg-clip-padding dark:bg-input/32`,
          )
          .attr("title", labels.join(", "))
          .children(
            h.span.class("shrink-0 text-muted-foreground").children(`${group.label}:`),
            h.span.class("truncate font-medium").children(summaryOf(labels)),
            h.button
              .class(
                "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              )
              .attrs({ type: "button", "aria-label": `Remove the ${group.label} filter` })
              .on("click", FacetsMessage.Changed({ group: group.id, values: [] }))
              .children(Icon(h, X, "size-3.5")),
          ),
      ),
      chips.length > 1
        ? Button(h, {
            variant: "ghost",
            class: `${ENTERS} text-muted-foreground hover:text-foreground`,
          })
            .on("click", FacetsMessage.ClickedClear())
            .children("Clear all")
        : null,
    );
  },
});
