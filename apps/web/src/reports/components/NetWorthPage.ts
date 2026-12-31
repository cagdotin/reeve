import { pickFrom } from "./pick-from.ts";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OutlineToggles } from "@reeve/ui/toggle-group";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import {
  ReportProps,
  definitionOf,
  explorationOf,
  scopedInput,
  shellProps,
} from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { exploring } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { netWorthInput } from "../inputs.ts";
import { intervalLabel, rangeLabel } from "../labels.ts";
import { NetWorthReport as NetWorthQuery } from "#api/operations";
import { reportPage } from "../report-page.ts";
import { NetWorthSettings } from "../settings.ts";
import type { NetWorthMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { NetWorthGraph } from "./graphs/NetWorthGraph.ts";
import { DataTable, Figures, HEADLINE, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

const netWorthSpec: ReportSpec<NetWorthMeta> = {
  title: "Net Worth",
  type: "net-worth",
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
      args: ({ props, reads }) =>
        writeTo(reads.book, scopedInput(netWorthSpec, props, netWorthInput)),
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) => $.run(exploring(netWorthSpec, $.props, change)),
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(netWorthSpec, h.props);
    const { settings } = exploration;
    const { mode = "trend" } = settings;
    const interval =
      settings.interval ?? AsyncResult.getOrElse(report, () => null)?.interval ?? "Monthly";
    return ReportShell(h, {
      props: shellProps(h.props, exploration, definitionOf("net-worth", exploration)),
      onEmit: { Renamed: changed },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          h.span.class("ms-auto flex items-center gap-2").children(
            pickFrom(h, {
              key: "interval",
              label: "Interval",
              items: INTERVALS.map((value) => ({ value, label: value })),
              value: interval,
              onPick: (picked) => changed({ interval: picked }),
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
                { label: "Date", value: ({ date }) => intervalLabel(date) },
                { label: "Assets", tone: "none", money: ({ assets }) => assets },
                { label: "Debt", money: ({ debt }) => -debt },
                { label: "Net worth", money: ({ netWorth }) => netWorth },
                { label: "Change", tone: "balance", money: ({ change }) => change },
              ],
            }),
          ),
        ),
      },
    });
  },
});

export const NetWorthPage = reportPage(netWorthSpec, NetWorthReport);
