import type { CategoryTargets } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Tooltip } from "@reeve/ui/tooltip";
import { marksOf } from "../category-targets.ts";
import { TARGET_ICONS } from "../icons.ts";

interface TargetButtonOptions<M> {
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
        Pressable(
          h,
          "bare",
          "flex h-5 shrink-0 items-center gap-1 rounded px-0.5 text-muted-foreground hover:bg-accent hover:text-foreground",
        )
          .attrs({ "aria-label": `${name} targets` })
          .on("click", onOpen)
          .children(
            marksOf(targets).map((mark) => Icon(h, TARGET_ICONS[mark], "size-3.5").key(mark)),
          ),
      ),
  });
