import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { ageText, ageTone, TREND } from "../age.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { ageOfMoneyInput } from "../inputs.ts";
import { rangeLabel } from "../labels.ts";
import { AgeOfMoneyReport as AgeOfMoneyQuery } from "../queries/AgeOfMoneyReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { AgeOfMoneySettings } from "../settings.ts";
import type { AgeOfMoneyMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { AgeOfMoneyGraph } from "./graphs/AgeOfMoneyGraph.ts";
import { Prose, Stack, Term } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const ageOfMoneySpec: ReportSpec<AgeOfMoneyMeta> = {
  title: "Age of Money",
  schema: AgeOfMoneySettings,
  defaults: () => ({ timeFrame: liveFrame(), granularity: "monthly" }),
  held: (definition) => (definition.type === "age-of-money" ? definition.settings : null),
};

const GRANULARITIES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
] as const;

const AgeOfMoneyMessage = UiSchema.TaggedEnum({ Changed: { change: AgeOfMoneySettings } });

const changed = (change: AgeOfMoneyMeta) => AgeOfMoneyMessage.Changed({ change });

export const AgeOfMoneyReport = Html.component({
  name: "AgeOfMoneyReport",
  props: ReportProps,
  model: Schema.Null,
  message: AgeOfMoneyMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: AgeOfMoneyQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(ageOfMoneySpec, props);

        return writeTo(reads.book, { ...ageOfMoneyInput(settings), scope });
      },
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) =>
    $.run(explore($.props.route, explorationOf(ageOfMoneySpec, $.props), change)),
  view: (h) => {
    const { report } = h.queries;
    const exploration = explorationOf(ageOfMoneySpec, h.props);
    const { scope, settings, unnamed } = exploration;

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "age-of-money",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          h.div.class("ms-auto").children(
            OutlineToggles(h, {
              key: "granularity",
              label: "Granularity",
              items: GRANULARITIES,
              value: settings.granularity ?? "monthly",
              onPick: (granularity) => changed({ granularity }),
            }),
          ),
        ],
        filters: Filters(h, settings, changed),
        body: QueryBody(h, report, (data) =>
          Stack(h).children(
            h.div.class("grid gap-1").children(
              h.span
                .class("text-xs text-muted-foreground")
                .children(`Age of money · ${rangeLabel(data.start, data.end)}`),
              h.span
                .class(cn("text-3xl font-semibold", ageTone(data.currentAge)))
                .children(ageText(data.currentAge)),
              h.span.class("text-sm text-muted-foreground").children(TREND[data.trend]),
              data.insufficientData
                ? PageAlert(h, {
                    key: "unmatched-spending",
                    variant: "info",
                    title: "Some spending could not be matched to income",
                    description: "Spending exceeded income in this period.",
                  })
                : null,
            ),
            AgeOfMoneyGraph(h, { report: data, busy: report.waiting }),
            Prose(h).children(
              h.p.children(
                Term(h, "Age of money"),
                " is how many days, on average, money sits in the budget before it is spent. Above 30 days you are spending last month's income rather than living paycheck to paycheck.",
              ),
              h.p.children(
                "Spending draws on the oldest income first (first in, first out); its age is the days between receiving that income and spending it. The figure is the average of the last ten outflows. Only budget accounts count, and transfers between them are left out.",
              ),
            ),
          ),
        ),
      },
    });
  },
});

export const AgeOfMoneyPage = reportPage({
  name: "AgeOfMoneyPage",
  title: ageOfMoneySpec.title,
  type: "age-of-money",
  report: (h, placed) => AgeOfMoneyReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, AgeOfMoneyQuery.layer)));
