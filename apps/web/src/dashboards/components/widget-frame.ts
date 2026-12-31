import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";

export const WIDGET_HEADER = "relative flex h-9 shrink-0 items-center gap-1.5 ps-3.5 pe-1.5";

export const WIDGET_TITLE = "min-w-0 flex-1 truncate text-sm font-medium";

export const WidgetFrame = <M>(h: Html.H<M>, className?: string) =>
  h.section.class(surfaceClass("card", cn("flex h-full flex-col overflow-hidden", className)));

export const WidgetBody = <M>(h: Html.H<M>) =>
  h.div.class("flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-3.5 pb-3");
