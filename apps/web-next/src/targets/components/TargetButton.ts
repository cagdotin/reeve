import type { CategoryTargets } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui-next/icon";
import { Tooltip } from "@reeve/ui-next/tooltip";
import { marksOf } from "../category-targets.ts";
import { TARGET_ICONS } from "../icons.ts";

export interface TargetButtonOptions<M> {
  readonly key: string;
  readonly name: string;
  readonly targets: CategoryTargets;
  readonly onOpen: M;
}

export const TargetButton = <M>(
  h: Html.H<M>,
  { key, name, onOpen, targets }: TargetButtonOptions<M>,
) =>
  Tooltip(h, {
    key,
    text: targets.sentences,
    list: true,
    class: "max-w-72",
    view: (trigger) =>
      trigger(
        h.button
          .class(
            "flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded px-0.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          )
          .attrs({ type: "button", "aria-label": `${name} targets` })
          .on("click", onOpen)
          .children(
            marksOf(targets).map((mark) => Icon(h, TARGET_ICONS[mark], "size-3.5").key(mark)),
          ),
      ),
  });
