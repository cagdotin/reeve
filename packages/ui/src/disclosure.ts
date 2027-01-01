import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Collapsible } from "effect/ui/kit";
import { Icon } from "./icon.ts";
import { ChevronDown } from "lucide";

const TRIGGERS = {
  quiet:
    "flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground [&>svg]:size-3.5",
  row: "flex w-full cursor-pointer flex-row-reverse items-center justify-between gap-4 rounded-sm py-3.5 text-start text-md font-medium outline-none underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground [&>svg]:transition-transform aria-expanded:[&>svg]:rotate-180",
};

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

interface DisclosureOptions<M, R> {
  readonly key: string;
  readonly label: string;
  readonly startsOpen?: boolean;
  readonly look?: keyof typeof TRIGGERS;
  readonly children: View.Content<M, R>;
}

export const Disclosure = <M, R>(h: Html.H<M>, options: DisclosureOptions<M, R>) =>
  DisclosureState(h, {
    key: options.key,
    props: { startsOpen: options.startsOpen === true },
    view: (disclosure) =>
      disclosure
        .root(h.div)
        .attr("data-slot", "collapsible")
        .children(
          disclosure
            .trigger(h.button.class(TRIGGERS[options.look ?? "quiet"]))
            .children(Icon(h, ChevronDown), options.label),
          disclosure
            .panel(
              h.div.class(
                "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0",
              ),
            )
            ?.children(options.children),
        ),
  });
