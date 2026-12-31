import { KIND_INFO, TARGET_KINDS } from "@reeve/contract/targets";
import type { TargetKind } from "@reeve/contract/targets";
import type { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { surfaceClass } from "@reeve/ui/surface";
import { TARGET_ICONS } from "../icons.ts";

interface KindPickerOptions<M> {
  readonly onPick: (kind: TargetKind) => M;
  readonly onCancel: M | null;
}

const kindButton = <M>(h: Html.H<M>, kind: TargetKind, onPick: (kind: TargetKind) => M) =>
  Pressable(
    h,
    "bare",
    surfaceClass("card", "flex items-start gap-3 p-3 text-left hover:bg-row-hover"),
  )
    .key(kind)
    .on("click", onPick(kind))
    .children(
      h.span
        .class(
          "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground",
        )
        .children(Icon(h, TARGET_ICONS[kind], "size-4")),
      h.span
        .class("grid gap-0.5")
        .children(
          h.span.class("text-sm font-medium").children(KIND_INFO[kind].label),
          h.span.class("text-xs text-muted-foreground").children(KIND_INFO[kind].description),
        ),
    );

const section = <M>(
  h: Html.H<M>,
  title: string,
  kinds: readonly TargetKind[],
  onPick: (kind: TargetKind) => M,
) =>
  h.section
    .class("grid gap-2")
    .attr("aria-label", title)
    .children(
      h.h3.class("text-xs font-medium text-muted-foreground").children(title),
      h.div
        .class("grid gap-2 sm:grid-cols-2")
        .children(kinds.map((kind) => kindButton(h, kind, onPick))),
    );

const common = TARGET_KINDS.filter((kind) => KIND_INFO[kind].common);

const others = TARGET_KINDS.filter((kind) => !KIND_INFO[kind].common);

export const KindPicker = <M>(h: Html.H<M>, { onCancel, onPick }: KindPickerOptions<M>) =>
  h.div
    .key("kinds")
    .class(surfaceClass("placeholder", "grid gap-4 p-3"))
    .children(
      h.div
        .class("flex items-center justify-between gap-2")
        .children(
          h.p
            .class("text-sm font-medium")
            .children(onCancel === null ? "What should this category do?" : "Add another target"),
          onCancel === null
            ? null
            : Button(h, { variant: "ghost" }).on("click", onCancel).children("Cancel"),
        ),
      section(h, "Most used", common, onPick),
      section(h, "More ways", others, onPick),
    );
