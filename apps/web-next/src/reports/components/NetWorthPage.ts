import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { netWorthInput } from "../inputs.ts";
import { intervalLabel, rangeLabel } from "../labels.ts";
import { NetWorthReport as NetWorthQuery } from "../queries/NetWorthReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { NetWorthSettings } from "../settings.ts";
import type { NetWorthMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { NetWorthGraph } from "./graphs/NetWorthGraph.ts";
import { DataTable, Figures, HEADLINE, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const netWorthSpec: ReportSpec<NetWorthMeta> = {
  title: "Net Worth",
  schema: NetWorthSettings,
  defaults: () => ({ timeFrame: liveFrame() }),
  held: (definition) => (definition.type === "net-worth" ? definition.settings : null),
};

const INTERVALS = ["Daily", "Weekly", "Monthly", "Yearly"] as const;

const MODES = [
  { value: "trend", label: "Trend" },
  { value: "stacked", label: "Stacked" },
] as const;

const NetWorthMessage = UiSchema.TaggedEnum({ Changed: { change: NetWorthSettings } });

const changed = (change: NetWorthMeta) => NetWorthMessage.Changed({ change });

export const NetWorthReport = Html.component({
  name: "NetWorthReport",
  props: ReportProps,
  model: Schema.Null,
  message: NetWorthMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: NetWorthQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(netWorthSpec, props);

        return writeTo(reads.book, { ...netWorthInput(settings), scope });
      },
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) =>
    $.run(explore($.props.route, explorationOf(netWorthSpec, $.props), change)),
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(netWorthSpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const { mode = "trend" } = settings;

    const interval =
      settings.interval ?? AsyncResult.getOrElse(report, () => null)?.interval ?? "Monthly";

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "net-worth",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: changed },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          h.span.class("ms-auto flex items-center gap-2").children(
            ChoiceSelect(h, {
              key: "interval",
              props: {
                label: "Interval",
                class: "w-auto min-w-28",
                items: INTERVALS.map((value) => ({ value, label: value })),
                value: interval,
              },
              onEmit: {
                Picked: ({ value }) => {
                  const picked = INTERVALS.find((each) => each === value);

                  return picked === undefined ? undefined : changed({ interval: picked });
                },
              },
            }),
            OutlineToggles(h, {
              key: "mode",
              label: "Graph",
              items: MODES,
              value: mode,
              onPick: (value) => changed({ mode: value }),
            }),
          ),
        ],
        filters: Filters(h, settings, changed),
        body: QueryBody(h, report, (data) =>
          Stack(h).children(
            Figures(h).children(
              MoneyFigure(
                h,
                book,
                `Net worth · ${rangeLabel(data.start, data.end)}`,
                data.netWorth,
                { class: HEADLINE },
              ),
              MoneyFigure(h, book, "Change", data.totalChange, { tone: "balance" }),
              data.highest === null ? null : MoneyFigure(h, book, "Highest", data.highest),
              data.lowest === null ? null : MoneyFigure(h, book, "Lowest", data.lowest),
            ),
            NetWorthGraph(h, { book, report: data, mode, busy: report.waiting }),
            DataTable(h, {
              book,
              rows: data.points.toReversed(),
              rowKey: ({ date }) => date,
              columns: [
                { key: "date", label: "Date", value: ({ date }) => intervalLabel(date) },
                {
                  key: "assets",
                  label: "Assets",
                  tone: "none",
                  money: ({ assets }) => assets,
                },
                { key: "debt", label: "Debt", money: ({ debt }) => -debt },
                {
                  key: "net",
                  label: "Net worth",
                  money: ({ netWorth }) => netWorth,
                },
                {
                  key: "change",
                  label: "Change",
                  tone: "balance",
                  money: ({ change }) => change,
                },
              ],
            }),
          ),
        ),
      },
    });
  },
});

export const NetWorthPage = reportPage({
  name: "NetWorthPage",
  title: netWorthSpec.title,
  type: "net-worth",
  report: (h, placed) => NetWorthReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, NetWorthQuery.layer)));
