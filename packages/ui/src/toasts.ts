import { constNull } from "effect/Function";
import type { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { ToastProvider } from "effect/ui/kit";
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide";
import { buttonClass } from "./button.ts";
import { cn } from "./cn.ts";
import { Icon } from "./icon.ts";

export { Toaster, ToasterRelay, ToastProvider } from "effect/ui/kit";

const ICONS = new Map([
  ["error", CircleAlert],
  ["info", Info],
  ["loading", LoaderCircle],
  ["success", CircleCheck],
  ["warning", TriangleAlert],
]);

const TOAST = [
  "absolute z-[calc(9999-var(--toast-index))] h-(--toast-calc-height) w-full select-none rounded-lg border bg-[color-mix(in_srgb,var(--popover),var(--color-black)_calc(1%*max(0,var(--toast-index,0))))] not-dark:bg-clip-padding text-popover-foreground shadow-popup [transition:transform_.5s_cubic-bezier(.22,1,.36,1),opacity_.5s,height_.15s,background-color_.5s] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-expanded:bg-popover dark:bg-[color-mix(in_srgb,var(--popover),var(--color-black)_calc(6%*max(0,var(--toast-index,0))))] dark:data-expanded:bg-popover dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
  "right-0 left-auto",
  "top-auto bottom-0 origin-[50%_calc(50%+50%*min(var(--toast-index,0),1))]",
  "after:absolute after:left-0 after:h-[calc(var(--toast-gap)+1px)] after:w-full",
  "after:bottom-full",
  "[--toast-calc-height:var(--toast-frontmost-height,var(--toast-height))] [--toast-gap:--spacing(3)] [--toast-peek:--spacing(3)] [--toast-scale:calc(max(0,1-(var(--toast-index)*.1)))] [--toast-shrink:calc(1-var(--toast-scale))]",
  "[--toast-calc-offset-y:calc(var(--toast-offset-y)*-1+var(--toast-index)*var(--toast-gap)*-1+var(--toast-swipe-movement-y))]",
  "transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--toast-peek))-(var(--toast-shrink)*var(--toast-calc-height))))_scale(var(--toast-scale))]",
  "data-limited:opacity-0",
  "data-expanded:h-(--toast-height)",
  "data-expanded:transform-[translateX(var(--toast-swipe-movement-x))_translateY(var(--toast-calc-offset-y))]",
  "motion-safe:data-starting-style:transform-[translateY(calc(100%+var(--toast-inset)))]",
  "data-ending-style:opacity-0",
  "motion-reduce:data-starting-style:opacity-0 motion-reduce:[transition:opacity_.5s,height_.15s,background-color_.5s]",
  "motion-safe:data-ending-style:not-data-limited:not-data-swipe-direction:transform-[translateY(calc(100%+var(--toast-inset)))]",
  "data-ending-style:data-[swipe-direction=left]:transform-[translateX(calc(var(--toast-swipe-movement-x)-100%-var(--toast-inset)))_translateY(var(--toast-calc-offset-y))]",
  "data-ending-style:data-[swipe-direction=right]:transform-[translateX(calc(var(--toast-swipe-movement-x)+100%+var(--toast-inset)))_translateY(var(--toast-calc-offset-y))]",
  "data-ending-style:data-[swipe-direction=up]:transform-[translateY(calc(var(--toast-swipe-movement-y)-100%-var(--toast-inset)))]",
  "data-ending-style:data-[swipe-direction=down]:transform-[translateY(calc(var(--toast-swipe-movement-y)+100%+var(--toast-inset)))]",
  "data-expanded:data-ending-style:data-[swipe-direction=left]:transform-[translateX(calc(var(--toast-swipe-movement-x)-100%-var(--toast-inset)))_translateY(var(--toast-calc-offset-y))]",
  "data-expanded:data-ending-style:data-[swipe-direction=right]:transform-[translateX(calc(var(--toast-swipe-movement-x)+100%+var(--toast-inset)))_translateY(var(--toast-calc-offset-y))]",
  "data-expanded:data-ending-style:data-[swipe-direction=up]:transform-[translateY(calc(var(--toast-swipe-movement-y)-100%-var(--toast-inset)))]",
  "data-expanded:data-ending-style:data-[swipe-direction=down]:transform-[translateY(calc(var(--toast-swipe-movement-y)+100%+var(--toast-inset)))]",
];

type ToastParts = Component.Headless.Parts<typeof ToastProvider>;

const icon = <M>(h: Html.H<M>, type: string | undefined) => {
  const data = ICONS.get(type ?? "");
  return data === undefined
    ? null
    : h.div
        .class("[&>svg]:h-lh [&>svg]:w-4 [&_svg]:pointer-events-none [&_svg]:shrink-0")
        .children(
          Icon(
            h,
            data,
            "in-data-[type=loading]:animate-spin in-data-[type=error]:text-destructive in-data-[type=info]:text-info in-data-[type=success]:text-success in-data-[type=warning]:text-warning in-data-[type=loading]:opacity-80",
          ),
        );
};

interface ToastAction<M> {
  readonly label: string;
  readonly message: M;
}

export const Toasts = <M>(
  h: Html.H<M>,
  toasts: ToastParts,
  actionOf: (toast: string) => ToastAction<M> | null = constNull,
) =>
  toasts
    .viewport(
      h.div.class(
        "fixed top-auto left-auto z-60 m-0 mx-auto flex w-[calc(100%-var(--toast-inset)*2)] max-w-90 overflow-visible border-0 bg-transparent p-0 text-sm right-[calc(var(--window-right)+var(--toast-inset))] bottom-[calc(var(--window-bottom)+--spacing(16))] [--toast-inset:--spacing(4)] sm:[--toast-inset:--spacing(8)] md:bottom-[calc(var(--window-bottom)+--spacing(4))]",
      ),
    )
    .attr("data-slot", "toast-viewport")
    .children(
      toasts.toasts.map((toast) => {
        const action = actionOf(toast.id);
        return toasts.root({ element: h.div.class(cn(TOAST)), toast }).children(
          h.div
            .class(
              "pointer-events-auto flex items-center justify-between gap-1.5 overflow-hidden px-3.5 py-3 text-sm",
            )
            .children(
              h.div
                .class("flex gap-2")
                .children(
                  icon(h, toast.type),
                  h.div
                    .class("flex flex-col gap-0.5")
                    .children(
                      toasts
                        .title({ element: h.p.class("font-medium"), toast })
                        .children(toast.title ?? ""),
                      toast.description === undefined
                        ? null
                        : toasts
                            .description({ element: h.p.class("text-muted-foreground"), toast })
                            .children(toast.description),
                    ),
                ),
              action === null
                ? null
                : toasts
                    .action({
                      element: h.button.class(buttonClass()).attr("data-slot", "toast-action"),
                      toast,
                    })
                    .on("click", action.message)
                    .children(action.label),
            ),
        );
      }),
    );
