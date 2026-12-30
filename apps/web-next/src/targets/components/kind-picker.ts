import { KIND_INFO, TARGET_KINDS } from "@reeve/contract/targets";
import type { TargetKind } from "@reeve/contract/targets";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { TARGET_ICONS } from "../icons.ts";

export interface KindPickerOptions<M> {
  readonly onPick: (kind: TargetKind) => M;
  readonly onCancel: M | null;
}

const kindButton = <M>(h: Html.H<M>, kind: TargetKind, onPick: (kind: TargetKind) => M) =>
  h.button
    .key(kind)
    .class(
      "flex cursor-pointer items-start gap-3 rounded-xl border bg-background p-3 text-left outline-none transition-colors hover:border-primary/40 hover:bg-primary/4 focus-visible:ring-2 focus-visible:ring-ring",
    )
    .attr("type", "button")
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
    .class("grid gap-4 rounded-xl border border-dashed p-3")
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
