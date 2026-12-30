import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { FileText, Sparkles } from "lucide";
import type { SentFile } from "#steward/desk";

export const PRESS =
  "transition-[scale,box-shadow,background-color] duration-150 ease-out active:scale-[0.97]";

export const CARD =
  "animate-rise rounded-xl border outline-none transition-[background-color,box-shadow,scale] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]";

const TONE_LOOKS = [
  { dot: "bg-orange-500", tile: "bg-orange-500/12 text-orange-700 dark:text-orange-300" },
  { dot: "bg-teal-500", tile: "bg-teal-500/12 text-teal-700 dark:text-teal-300" },
  { dot: "bg-violet-500", tile: "bg-violet-500/12 text-emerald-700 dark:text-emerald-300" },
  { dot: "bg-amber-500", tile: "bg-amber-500/14 text-amber-700 dark:text-amber-300" },
  { dot: "bg-rose-500", tile: "bg-rose-500/12 text-rose-700 dark:text-rose-300" },
] as const;

export const toneLook = (tone: number) => TONE_LOOKS[tone] ?? TONE_LOOKS[0];

export const ToneDot = <M>(h: Html.H<M>, tone: number, className?: string) =>
  h.span.class("size-2 shrink-0 rounded-[calc(var(--radius)*0.3)]", toneLook(tone).dot, className);

export const Mark = <M>(h: Html.H<M>, className?: string) =>
  h.span
    .class(
      cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground [&_svg]:size-3.5",
        className,
      ),
    )
    .attr("aria-hidden", "true")
    .children(Icon(h, Sparkles));

export const FileChip = <M>(
  h: Html.H<M>,
  { name, size }: SentFile,
  remove: View.Content<M> | null = null,
) =>
  h.span
    .class(
      "inline-flex h-7 max-w-48 items-center gap-1.5 rounded-lg border bg-background ps-2 pe-1 text-xs dark:bg-input/32",
    )
    .children(
      Icon(h, FileText, "size-3.5 shrink-0 text-muted-foreground"),
      h.span.class("truncate font-medium").children(name),
      h.span.class("shrink-0 text-muted-foreground tabular-nums").children(size),
      remove ?? h.span.class("w-1"),
    );
