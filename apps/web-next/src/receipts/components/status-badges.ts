import type { ReceiptStatus } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui-next/badge";
import { STEPS } from "../progress.ts";

export const StatusBadges = <M>(h: Html.H<M>, status: ReceiptStatus) =>
  h.span
    .class("flex flex-wrap gap-1")
    .children(
      STEPS.map((step) =>
        status[step.flag]
          ? Badge(h, { variant: "success" }).key(step.flag).children(step.done)
          : Badge(h, { variant: "outline", class: "text-muted-foreground" })
              .key(step.flag)
              .children(step.open),
      ),
    );
