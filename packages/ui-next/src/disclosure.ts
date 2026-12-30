import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Collapsible } from "effect/ui/kit";
import { Icon } from "./icon.ts";
import { ChevronDown } from "lucide";

const DisclosureStateMessage = UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean } });

const DisclosureState = Html.component({
  name: "DisclosureState",
  props: Schema.Struct({ startsOpen: Schema.Boolean }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: DisclosureStateMessage,
  restore: false,
}).make({
  init: ($) => ({ open: $.props.startsOpen }),
  update: { Toggled: ($, { open }) => $.evolve({ open }) },
  parts: (p, model) =>
    p.child(Collapsible, {
      props: { open: model.open },
      onEmit: {
        Toggled: ({ open }) => DisclosureStateMessage.Toggled({ open }),
        Settled: constUndefined,
      },
      parts: (collapsible) => collapsible,
    }),
});

export interface DisclosureOptions<C> {
  readonly key: string;
  readonly label: string;
  readonly startsOpen?: boolean;
  readonly children: C;
}

export const Disclosure = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: DisclosureOptions<C>,
) =>
  DisclosureState(h, {
    key: options.key,
    props: { startsOpen: options.startsOpen === true },
    view: (disclosure) =>
      disclosure
        .root(h.div)
        .attr("data-slot", "collapsible")
        .children(
          disclosure
            .trigger(
              h.button.class(
                "flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground",
              ),
            )
            .children(Icon(h, ChevronDown, "size-3.5"), options.label),
          disclosure
            .panel(
              h.div.class(
                "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0",
              ),
            )
            ?.children(options.children),
        ),
  });
