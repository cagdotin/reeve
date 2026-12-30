import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "@reeve/ui-next/icons";
import { InSlot } from "../services/FrameSlots.ts";

const VARIANTS = {
  error: {
    icon: CircleAlert,
    tone: "order-1 bg-destructive/8 text-destructive-foreground",
    role: "alert",
  },
  warning: {
    icon: TriangleAlert,
    tone: "order-2 bg-warning/8 text-warning-foreground",
    role: "status",
  },
  info: { icon: Info, tone: "order-3 bg-info/8 text-info-foreground", role: "status" },
  success: {
    icon: CircleCheck,
    tone: "order-4 bg-success/8 text-success-foreground",
    role: "status",
  },
} as const;

export interface PageAlertOptions<M, R> {
  readonly key: string;
  readonly variant: keyof typeof VARIANTS;
  readonly title: string | View.Content<M>;
  readonly description?: string | undefined;
  readonly action?: View.Content<M, R>;
  readonly inPane?: boolean;
}

export const PageAlert = <M, R = never>(h: Html.H<M>, options: PageAlertOptions<M, R>) => {
  const { icon, role, tone } = VARIANTS[options.variant];

  return InSlot(
    h,
    options.inPane === true ? "pane-alerts" : "alerts",
    h.div
      .class(cn("flex min-h-9 items-center gap-2 border-b px-4 py-1 text-[13px]", tone))
      .attrs({ role, "data-variant": options.variant })
      .children(
        Icon(h, icon, "size-3.5 shrink-0"),
        h.p
          .class("min-w-0 flex-1")
          .children(
            h.span.class("font-medium").children(options.title),
            options.description === undefined
              ? null
              : h.span.class("ms-1.5").children(options.description),
          ),
        options.action === undefined ? null : h.div.class("shrink-0").children(options.action),
      ),
    options.key,
  );
};
