import { cn } from "./cn.ts";

export const layerClass = (className?: string) =>
  cn(
    "z-50 m-0 overflow-visible border-0 bg-transparent p-0 text-start font-normal text-foreground text-sm normal-case tracking-normal whitespace-normal",
    className,
  );

export const PANEL =
  "relative flex origin-(--transform-origin) rounded-lg border glass shadow-popup outline-none before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]";

export const FADE =
  "transition-[scale,opacity] data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 data-instant:duration-0";
