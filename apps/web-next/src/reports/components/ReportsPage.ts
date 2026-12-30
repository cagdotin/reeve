import { Schema } from "effect";
import type { Html as HtmlTypes } from "effect/ui/html";
import { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronRight, Plus } from "@reeve/ui-next/icons";
import { AppRoute } from "#routes";
import { Page } from "#shell/components/Page";
import { REPORT_LIBRARY } from "../library.ts";
import type { ReportEntry } from "../library.ts";
import { ReportSelector } from "./ReportSelector.ts";

const NAME = "All reports";

const card = <M>(h: HtmlTypes.H<M>, { about, icon, label, to }: ReportEntry) =>
  h.li.key(to).children(
    h.a
      .class(
        "flex h-16 items-center gap-3 rounded-xl border bg-card px-4 outline-none transition-shadow duration-150 hover:shadow-[inset_0_0_0_1px_var(--input)] focus-visible:ring-2 focus-visible:ring-ring",
      )
      .attr("href", to)
      .children(
        h.span
          .class("flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary")
          .children(Icon(h, icon, "size-4")),
        h.span
          .class("min-w-0 flex-1")
          .children(
            h.span.class("block truncate text-sm font-semibold").children(label),
            h.span.class("block truncate text-xs text-muted-foreground").children(about),
          ),
        Icon(h, ChevronRight, "size-4 shrink-0 text-muted-foreground"),
      ),
  );

export const ReportsPage = Html.component({
  name: "ReportsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Reports"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      title: NAME,
      context: ReportSelector(h, { props: { name: NAME, route: h.props.route } }),
      actions: ButtonLink(h, AppRoute.ReportCustom.href(), { variant: "ghost" }).children(
        Icon(h, Plus),
        "New custom report",
      ),
      children: [
        h.div.class("grid gap-6").children(
          REPORT_LIBRARY.map(({ label, reports }) =>
            h.section
              .key(label)
              .class("grid gap-3")
              .attr("aria-label", label)
              .children(
                h.h2.class("text-[17px] text-muted-foreground").children(label),
                h.ul
                  .class("grid grid-cols-2 gap-2 max-lg:grid-cols-1")
                  .children(reports.map((report) => card(h, report))),
              ),
          ),
        ),
      ],
    }),
});
