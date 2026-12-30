import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ChartLegend } from "@reeve/ui-next/charts/parts";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf } from "../frames.ts";
import { calendarFrame, calendarInput } from "../inputs.ts";
import { CalendarReport as CalendarQuery } from "../queries/CalendarReport.ts";
import { ListTransactions } from "#register/queries/ListTransactions";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { CalendarSettings } from "../settings.ts";
import type { CalendarMeta } from "../settings.ts";
import { DayTransactions } from "./DayTransactions.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { MonthGraph } from "./graphs/CalendarGraph.ts";
import { Figures, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const calendarSpec: ReportSpec<CalendarMeta> = {
  title: "Calendar",
  schema: CalendarSettings,
  defaults: () => ({ timeFrame: calendarFrame() }),
  held: (definition) => (definition.type === "calendar" ? definition.settings : null),
};

const CalendarMessage = UiSchema.TaggedEnum({
  Changed: { change: CalendarSettings },
  PickedDay: { day: Schema.String },
  ClosedDay: {},
});

const changed = (change: CalendarMeta) => CalendarMessage.Changed({ change });

export const CalendarReport = Html.component({
  name: "CalendarReport",
  props: ReportProps,
  model: Schema.Struct({ day: Schema.NullOr(Schema.String) }),
  message: CalendarMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: CalendarQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(calendarSpec, props);

        return writeTo(reads.book, { ...calendarInput(settings), scope });
      },
    },
  },
}).make({
  init: () => ({ day: null }),
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(calendarSpec, $.props), change)),
    PickedDay: ($, { day }) => $.evolve({ day }),
    ClosedDay: ($) => $.evolve({ day: null }),
  },
  view: (h, { day }) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(calendarSpec, h.props);
    const { scope, settings, unnamed } = exploration;

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "calendar",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          RangePicker(h, {
            frame: frameOf(settings.timeFrame, calendarFrame()),
            onChange: changed,
          }),
          FilterButton(h, settings, changed),
        ],
        filters: Filters(h, settings, changed),
        body: QueryBody(h, report, ({ months }) => {
          const income = months.reduce((sum, { totalIncome }) => sum + totalIncome, 0);
          const expenses = months.reduce((sum, { totalExpense }) => sum + totalExpense, 0);

          return Stack(h).children(
            Figures(h).children(
              MoneyFigure(h, book, "Income", income),
              MoneyFigure(h, book, "Expenses", expenses),
              ChartLegend(h, {
                class: "ms-auto",
                items: [
                  { label: "Income", color: seriesColor(0) },
                  { label: "Expenses", color: CHROME.out },
                ],
              }),
            ),
            day === null
              ? null
              : DayTransactions(h, {
                  key: "day",
                  props: { day },
                  onEmit: { Closed: () => CalendarMessage.ClosedDay() },
                }),
            h.div
              .key("months")
              .class("grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-6")
              .children(
                months.toReversed().map((month) =>
                  h.div
                    .key(month.month)
                    .class("contents")
                    .children(
                      MonthGraph(h, {
                        book,
                        month,
                        onPick: (picked) => CalendarMessage.PickedDay({ day: picked }),
                      }),
                    ),
                ),
              ),
          );
        }),
      },
    });
  },
});

export const CalendarPage = reportPage({
  name: "CalendarPage",
  title: calendarSpec.title,
  type: "calendar",
  report: (h, placed) => CalendarReport(h, placed),
}).pipe(
  Component.provide(Layer.mergeAll(reportLayer, CalendarQuery.layer, ListTransactions.layer)),
);
