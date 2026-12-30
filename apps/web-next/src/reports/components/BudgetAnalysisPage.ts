import { currentMonth } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Download, Settings2 } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { isLoaded, QueryBody } from "#shell/components/Page";
import { budgetCsv, csvFileName } from "../budget-csv.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { budgetAnalysisInput } from "../inputs.ts";
import { longMonth, rangeLabel } from "../labels.ts";
import { BudgetAnalysisReport as BudgetAnalysisQuery } from "../queries/BudgetAnalysisReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { DownloadCsv } from "../services/DownloadCsv.ts";
import { BudgetAnalysisSettings } from "../settings.ts";
import type { BudgetAnalysisMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { BudgetAnalysisGraph } from "./graphs/BudgetAnalysisGraph.ts";
import { DataTable, Figures, HEADLINE, MoneyFigure, Prose, Stack, Term } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const budgetAnalysisSpec: ReportSpec<BudgetAnalysisMeta> = {
  title: "Budget Analysis",
  schema: BudgetAnalysisSettings,
  defaults: () => ({
    timeFrame: liveFrame(),
    graphType: "Bar",
    showBalance: true,
    balanceOnly: false,
    showHiddenCategories: false,
  }),
  held: (definition) => (definition.type === "budget-analysis" ? definition.settings : null),
};

const GRAPH_TYPES = [
  { value: "Bar", label: "Bars" },
  { value: "Line", label: "Lines" },
] as const;

const lastSelectableMonth = () => `${Number(currentMonth().slice(0, 4)) + 1}-12`;

const BudgetAnalysisMessage = UiSchema.TaggedEnum({
  Changed: { change: BudgetAnalysisSettings },
  ClickedExport: {},
});

const changed = (change: BudgetAnalysisMeta) => BudgetAnalysisMessage.Changed({ change });

const ExportButton = <M>(h: Html.H<M>, disabled: boolean) =>
  Button(h, { variant: "ghost", disabled }).children(Icon(h, Download), "Export CSV");

export const BudgetAnalysisReport = Html.component({
  name: "BudgetAnalysisReport",
  props: ReportProps,
  model: Schema.Null,
  message: BudgetAnalysisMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: BudgetAnalysisQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, budgetAnalysisInput(explorationOf(budgetAnalysisSpec, props).settings)),
    },
  },
}).make({
  init: () => null,
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(budgetAnalysisSpec, $.props), change)),
    ClickedExport: ($) => {
      const report = AsyncResult.getOrElse($.queries.report, () => null);
      const { name } = explorationOf(budgetAnalysisSpec, $.props);

      return report === null
        ? $.model
        : $.run(DownloadCsv.make({ name: csvFileName(name), text: budgetCsv(report) }));
    },
  },
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(budgetAnalysisSpec, h.props);
    const { scope, settings, unnamed } = exploration;

    const {
      balanceOnly = false,
      graphType = "Bar",
      showBalance = true,
      showHiddenCategories = false,
    } = settings;

    const options = [
      { label: "Show balance", checked: showBalance, change: { showBalance: !showBalance } },
      { label: "Show categories", checked: !balanceOnly, change: { balanceOnly: !balanceOnly } },
      {
        label: "Show hidden categories",
        checked: showHiddenCategories,
        change: { showHiddenCategories: !showHiddenCategories },
      },
    ];

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "budget-analysis",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        actions: ExportButton(h, !isLoaded(report)).on(
          "click",
          BudgetAnalysisMessage.ClickedExport(),
        ),
        controls: [
          RangePicker(h, {
            frame: frameOf(settings.timeFrame, liveFrame()),
            latest: lastSelectableMonth(),
            onChange: changed,
          }),
          FilterButton(h, settings, changed),
          h.div.class("ms-auto flex items-center gap-2").children(
            OutlineToggles(h, {
              key: "graph-type",
              label: "Chart type",
              items: GRAPH_TYPES,
              value: graphType,
              onPick: (picked) => changed({ graphType: picked }),
            }),
            Menu(h, {
              key: "options",
              align: "end",
              groups: [
                {
                  id: "options",
                  items: options.map(({ checked, label }) => ({
                    value: label,
                    label,
                    kind: "check",
                    checked,
                  })),
                },
              ],
              onPick: (value) => {
                const option = options.find(({ label }) => label === value);

                return option === undefined ? undefined : changed(option.change);
              },
              trigger: (trigger) =>
                trigger({
                  element: Button(h, { variant: "outline" }).children(
                    Icon(h, Settings2),
                    "Options",
                  ),
                }),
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
                `Ending balance · ${rangeLabel(data.start, data.end)}`,
                data.endingBalance,
                { tone: "balance", class: HEADLINE },
              ),
              MoneyFigure(h, book, "Budgeted", data.totalBudgeted),
              MoneyFigure(h, book, "Spent", data.totalSpent),
              MoneyFigure(h, book, "Overspending adjustment", data.totalOverspendingAdjustment),
            ),
            BudgetAnalysisGraph(h, {
              book,
              report: data,
              graphType,
              showBalance,
              balanceOnly,
              busy: report.waiting,
            }),
            DataTable(h, {
              book,
              rows: data.intervals.toReversed(),
              rowKey: ({ date }) => date,
              columns: [
                { key: "date", label: "Month", value: ({ date }) => longMonth(date) },
                {
                  key: "budgeted",
                  label: "Budgeted",
                  tone: "none",
                  money: ({ budgeted }) => budgeted,
                },
                { key: "spent", label: "Spent", tone: "none", money: ({ spent }) => spent },
                {
                  key: "adjustment",
                  label: "Overspending adjustment",
                  tone: "none",
                  money: ({ overspendingAdjustment }) => overspendingAdjustment,
                },
                { key: "balance", label: "Balance", money: ({ balance }) => balance },
              ],
            }),
            Prose(h).children(
              h.p.children(
                Term(h, "Budgeted"),
                " is what the expense categories were given each month, ",
                Term(h, "spent"),
                " what they spent. The ",
                Term(h, "overspending adjustment"),
                " is last month's overspending in categories that do not roll it over, reset at the month's start.",
              ),
              h.p.children(
                "The ",
                Term(h, "balance"),
                " starts from what the month before the range carries over and follows each category's rollover setting. Only category and category group filters apply.",
              ),
            ),
          ),
        ),
      },
    });
  },
});

export const BudgetAnalysisPage = reportPage({
  name: "BudgetAnalysisPage",
  title: budgetAnalysisSpec.title,
  type: "budget-analysis",
  actions: (h) => ExportButton(h, true),
  report: (h, placed) => BudgetAnalysisReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, BudgetAnalysisQuery.layer)));
