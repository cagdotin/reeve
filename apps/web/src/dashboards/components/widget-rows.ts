import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";

export const WidgetRows = <M>(h: Html.H<M>) => h.ul.class("min-h-0 flex-1 overflow-hidden");

export const WidgetRow = <M>(h: Html.H<M>, key: string, className?: string) =>
  h.li.key(key).class(cn("group/row h-9 border-b text-sm last:border-b-0", className));

export const ROW_LINE = "flex size-full items-center gap-3";

export const ROW_NAME = "min-w-0 flex-1 truncate";

export const PRESSED_NAME = cn(ROW_NAME, "underline-offset-2 group-hover/row:underline");
