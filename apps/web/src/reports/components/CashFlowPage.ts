import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { writeTo } from "#api/book-data";
import { CashFlowReport as CashFlowQuery } from "#api/operations";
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
import { cashFlowInput } from "../inputs.ts";
import { intervalLabel, rangeLabel } from "../labels.ts";
import { reportPage } from "../report-page.ts";
import { CashFlowSettings } from "../settings.ts";
import type { CashFlowMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { CashFlowGraph } from "./graphs/CashFlowGraph.ts";
import { DataTable, Figures, HEADLINE, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

const cashFlowSpec: ReportSpec<CashFlowMeta> = {
  title: "Cash Flow",
  type: "cash-flow",
  schema: CashFlowSettings,
  defaults: () => ({ timeFrame: liveFrame(), showBalance: true }),
  held: (definition) => (definition.type === "cash-flow" ? definition.settings : null),
};

const CashFlowMessage = UiSchema.TaggedEnum({ Changed: { change: CashFlowSettings } });

const changed = (change: CashFlowMeta) => CashFlowMessage.Changed({ change });

export const CashFlowReport = Html.component({
  name: "CashFlowReport",
  props: ReportProps,
  model: Schema.Null,
  message: CashFlowMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: CashFlowQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, scopedInput(cashFlowSpec, props, cashFlowInput)),
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) => $.run(exploring(cashFlowSpec, $.props, change)),
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(cashFlowSpec, h.props);
    const { settings } = exploration;
    const { showBalance = true } = settings;
    return ReportShell(h, {
      props: shellProps(h.props, exploration, definitionOf("cash-flow", exploration)),
      onEmit: { Renamed: changed },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          Button(h, { variant: "outline", class: "ms-auto" })
            .on("click", changed({ showBalance: !showBalance }))
            .children(showBalance ? "Hide balance" : "Show balance"),
        ],
        filters: Filters(h, settings, changed),
        body: QueryBody(h, report, (data) =>
          Stack(h).children(
            Figures(h).children(
              MoneyFigure(
                h,
                book,
                `Change · ${rangeLabel(data.start, data.end)}`,
                data.totalIncome + data.totalExpenses + data.totalTransfers,
                { tone: "balance", class: HEADLINE },
              ),
              MoneyFigure(h, book, "Income", data.totalIncome),
              MoneyFigure(h, book, "Expenses", data.totalExpenses),
              MoneyFigure(h, book, "Transfers", data.totalTransfers),
              MoneyFigure(h, book, "Ending balance", data.balance),
            ),
            CashFlowGraph(h, { book, report: data, showBalance, busy: report.waiting }),
            DataTable(h, {
              book,
              rows: data.points.toReversed(),
              rowKey: ({ date }) => date,
              columns: [
                { label: "Date", value: ({ date }) => intervalLabel(date) },
                { label: "Income", tone: "none", money: ({ income }) => income },
                { label: "Expenses", money: ({ expenses }) => expenses },
                { label: "Transfers", money: ({ transfers }) => transfers },
                { label: "Balance", money: ({ balance }) => balance },
              ],
            }),
          ),
        ),
      },
    });
  },
});

export const CashFlowPage = reportPage(cashFlowSpec, CashFlowReport);
