import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown } from "@reeve/ui-next/icons";
import { Popover } from "@reeve/ui-next/popover";
import { FacetGroupSchema, labelsOf, summaryOf } from "./facet-values.ts";
import { FacetPanel } from "./FacetPanel.ts";

const FacetSelectMessage = UiSchema.TaggedEnum({
  Changed: { values: Schema.Array(Schema.String) },
});

export const FacetSelectEvents = UiSchema.TaggedEnum({
  Changed: { values: Schema.Array(Schema.String) },
});

export const FacetSelect = Html.component({
  name: "FacetSelect",
  props: Schema.Struct({ group: FacetGroupSchema, value: Schema.Array(Schema.String) }),
  model: Schema.Null,
  message: FacetSelectMessage,
  events: FacetSelectEvents,
}).make({
  init: () => null,
  update: ($, { values }) => $.emit(FacetSelectEvents.Changed({ values })),
  view: (h) => {
    const { group, value } = h.props;
    const labels = labelsOf(group, value);
    const picked = value.length > 0;

    return Popover(h, {
      key: "facet",
      align: "start",
      class: "max-h-(--available-height) w-72 flex-col overflow-y-auto",
      trigger: (trigger) =>
        trigger({
          element: Button(h, { variant: picked ? "outline" : "ghost" })
            .attr("title", picked ? labels.join(", ") : undefined)
            .children(
              h.span.class(cn(picked && "text-muted-foreground")).children(group.label),
              picked ? h.span.class("max-w-48 truncate").children(summaryOf(labels)) : null,
              Icon(h, ChevronDown, "text-muted-foreground"),
            ),
        }),
      children: () => [
        FacetPanel(h, {
          props: { groups: [group], value: { [group.id]: value } },
          onEmit: { Changed: ({ values }) => FacetSelectMessage.Changed({ values }) },
        }),
        picked
          ? h.div.class("border-t p-1.5").children(
              Button(h, { variant: "ghost", class: "w-full" })
                .on("click", FacetSelectMessage.Changed({ values: [] }))
                .children(`Clear ${group.label.toLowerCase()}`),
            )
          : null,
      ],
    });
  },
});
