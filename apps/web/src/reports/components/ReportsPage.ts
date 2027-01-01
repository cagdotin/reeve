import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html as HtmlTypes } from "effect/ui/html";
import { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { ChevronRight, Plus } from "@reeve/ui/icons";
import { PRESSABLE_CARD, surfaceClass } from "@reeve/ui/surface";
import { ofBook } from "#api/book-data";
import { ListSavedReports } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { failureOf, FailureNote, isLoaded, Page, QueryBody } from "#shell/components/Page";
import { REPORT_LIBRARY, savedEntries } from "../library.ts";
import type { ReportEntry } from "../library.ts";

const card = <M>(h: HtmlTypes.H<M>, { about, icon, label, to }: ReportEntry) =>
  h.li.key(to).children(
    h.a
      .class(surfaceClass("card", cn(PRESSABLE_CARD, "flex h-16 items-center gap-3 px-4")))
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

const section = <M>(h: HtmlTypes.H<M>, label: string, reports: readonly ReportEntry[]) =>
  h.section
    .key(label)
    .class("grid gap-3")
    .attr("aria-label", label)
    .children(
      h.h2.class("text-md text-muted-foreground").children(label),
      h.ul
        .class("grid grid-cols-2 gap-2 max-lg:grid-cols-1")
        .attr("data-slot", "card-list")
        .children(reports.map((report) => card(h, report))),
    );

export const ReportsPage = Html.component({
  name: "ReportsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Reports"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: { saved: { query: ListSavedReports, args: ofBook } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { saved } = h.queries;
    const entries = savedEntries(AsyncResult.getOrElse(saved, () => []));
    const settled = isLoaded(saved) || Option.isSome(failureOf(saved));
    return Page(h, {
      title: "All reports",
      actions: ButtonLink(h, AppRoute.ReportCustom.href(), { variant: "ghost" }).children(
        Icon(h, Plus),
        "New custom report",
      ),
      children: settled
        ? [
            FailureNote(h, saved),
            h.div.class("grid gap-6").children(
              entries.length === 0 ? null : section(h, "Saved reports", entries),
              REPORT_LIBRARY.map(({ label, reports }) => section(h, label, reports)),
            ),
          ]
        : [QueryBody(h, saved, () => h.div)],
    });
  },
});
