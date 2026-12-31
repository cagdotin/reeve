import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ChevronLeft } from "@reeve/ui/icons";
import { AppRoute } from "#routes";
import { isWidget } from "../source.ts";
import type { ReportSourceValue } from "../source.ts";

const wayOut = (source: ReportSourceValue | null) =>
  isWidget(source)
    ? {
        href: AppRoute.Home.href({ search: { dashboard: source.dashboard.id } }),
        label: source.dashboard.name,
      }
    : { href: AppRoute.Reports.href(), label: "All reports" };

export const ReportName = <M>(
  h: Html.H<M>,
  name: string,
  source: ReportSourceValue | null = null,
) => {
  const { href, label } = wayOut(source);
  return h.div.class("flex min-w-0 items-center gap-1").children(
    ButtonLink(h, href, {
      variant: "ghost",
      class: "text-muted-foreground hover:text-foreground",
    }).children(
      Icon(h, ChevronLeft),
      h.span.class("max-w-28 truncate md:max-w-56").children(label),
    ),
    h.span
      .class("min-w-0 truncate text-base font-medium sm:text-sm")
      .attrs({ "aria-hidden": "true", "data-slot": "report-name", title: name })
      .children(name),
  );
};
