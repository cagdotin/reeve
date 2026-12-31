import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ChevronLeft } from "@reeve/ui/icons";
import { AppRoute } from "#routes";

export const ReportName = <M>(h: Html.H<M>, name: string) =>
  h.div.class("flex min-w-0 items-center gap-1").children(
    ButtonLink(h, AppRoute.Reports.href(), {
      variant: "ghost",
      class: "text-muted-foreground hover:text-foreground",
    }).children(Icon(h, ChevronLeft), "All reports"),
    h.span
      .class("min-w-0 truncate text-base font-medium sm:text-sm")
      .attrs({ "aria-hidden": "true", "data-slot": "report-name", title: name })
      .children(name),
  );
