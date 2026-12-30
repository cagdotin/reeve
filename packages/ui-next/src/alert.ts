import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

const BASE =
  "relative grid w-full items-start gap-x-2 gap-y-0.5 rounded-xl border px-3.5 py-3 text-card-foreground text-sm has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-[>svg]:gap-x-2 [&>svg]:h-lh [&>svg]:w-4";

const VARIANTS = {
  default: "bg-transparent dark:bg-input/32 [&>svg]:text-muted-foreground",
  error: "border-destructive/32 bg-destructive/4 [&>svg]:text-destructive",
  info: "border-info/32 bg-info/4 [&>svg]:text-info",
  success: "border-success/32 bg-success/4 [&>svg]:text-success",
  warning: "border-warning/32 bg-warning/4 [&>svg]:text-warning",
};

export const Alert = <M>(
  h: Html.H<M>,
  {
    variant = "default",
    class: className,
  }: { variant?: keyof typeof VARIANTS; class?: string } = {},
) =>
  h.div
    .class(cn(BASE, VARIANTS[variant], className))
    .attrs({ "data-slot": "alert", role: "alert" });

export const AlertTitle = <M>(h: Html.H<M>) =>
  h.div.class("font-medium [svg~&]:col-start-2").attr("data-slot", "alert-title");

export const AlertDescription = <M>(h: Html.H<M>) =>
  h.div
    .class("flex flex-col gap-2.5 text-muted-foreground [svg~&]:col-start-2")
    .attr("data-slot", "alert-description");

export const AlertAction = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "flex gap-1 max-sm:col-start-2 max-sm:mt-2 sm:row-start-1 sm:row-end-3 sm:self-center sm:[[data-slot=alert-description]~&]:col-start-2 sm:[[data-slot=alert-title]~&]:col-start-2 sm:[svg~&]:col-start-2 sm:[svg~[data-slot=alert-description]~&]:col-start-3 sm:[svg~[data-slot=alert-title]~&]:col-start-3",
    )
    .attr("data-slot", "alert-action");
