import type { Book } from "@reeve/contract";
import type { CrossoverReport as CrossoverData } from "@reeve/contract/catalog";
import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ChoiceSelect, ChoicesSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { recordQueries, recordsOf } from "#rules/record-queries";
import { QueryBody } from "#shell/components/Page";
import { expenseChoices, openAccountChoices } from "../assumptions.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf } from "../frames.ts";
import { crossoverFrame, crossoverInput } from "../inputs.ts";
import { longMonth, tenths } from "../labels.ts";
import { CrossoverReport as CrossoverQuery } from "../queries/CrossoverReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { CrossoverSettings } from "../settings.ts";
import type { CrossoverMeta } from "../settings.ts";
import { AssumptionInput } from "./AssumptionInput.ts";
import { RangePicker } from "./filter-controls.ts";
import { CrossoverGraph } from "./graphs/CrossoverGraph.ts";
import { Figure, Figures, HEADLINE, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const crossoverSpec: ReportSpec<CrossoverMeta> = {
  title: "Crossover Point",
  schema: CrossoverSettings,
  defaults: () => ({ timeFrame: crossoverFrame() }),
  held: (definition) => (definition.type === "crossover" ? definition.settings : null),
};

const PROJECTIONS = [
  { value: "hampel", label: "Hampel filtered median" },
  { value: "median", label: "Median" },
  { value: "mean", label: "Mean" },
] as const;

const DEFAULT_WITHDRAWAL = 0.04;

const CrossoverMessage = UiSchema.TaggedEnum({ Changed: { change: CrossoverSettings } });

type Message = typeof CrossoverMessage.Type;

const changed = (change: CrossoverMeta) => CrossoverMessage.Changed({ change });

const assumptions = (h: Html.H<Message>, settings: CrossoverMeta) => {
  const {
    estimatedReturn = null,
    expectedContribution = null,
    expenseAdjustmentFactor = 1,
    projectionType = "hampel",
    safeWithdrawalRate = DEFAULT_WITHDRAWAL,
  } = settings;

  return h.div.class("flex flex-wrap items-center gap-4").children(
    AssumptionInput(h, {
      key: "withdrawal",
      props: { kind: "percent", label: "Safe withdrawal rate", value: safeWithdrawalRate },
      onEmit: {
        Changed: ({ value }) => changed({ safeWithdrawalRate: value ?? DEFAULT_WITHDRAWAL }),
      },
    }),
    AssumptionInput(h, {
      key: "return",
      props: {
        kind: "percent",
        label: "Expected return",
        placeholder: "History",
        value: estimatedReturn,
      },
      onEmit: { Changed: ({ value }) => changed({ estimatedReturn: value }) },
    }),
    AssumptionInput(h, {
      key: "contribution",
      props: {
        kind: "money",
        label: "Monthly contribution",
        placeholder: "None",
        value: expectedContribution,
      },
      onEmit: { Changed: ({ value }) => changed({ expectedContribution: value }) },
    }),
    AssumptionInput(h, {
      key: "adjustment",
      props: { kind: "percent", label: "Expense adjustment", value: expenseAdjustmentFactor },
      onEmit: { Changed: ({ value }) => changed({ expenseAdjustmentFactor: value ?? 1 }) },
    }),
    ChoiceSelect(h, {
      key: "projection",
      props: {
        label: "Expense projection",
        class: "w-auto min-w-28",
        items: PROJECTIONS,
        value: projectionType,
      },
      onEmit: {
        Picked: ({ value }) => {
          const picked = PROJECTIONS.find((each) => each.value === value);

          return picked === undefined ? undefined : changed({ projectionType: picked.value });
        },
      },
    }),
  );
};

const figures = <M>(h: Html.H<M>, book: Book, data: CrossoverData) =>
  Figures(h).children(
    Figure(
      h,
      "Crossover",
      h.span
        .class(HEADLINE)
        .children(data.crossoverMonth === null ? "Not in sight" : longMonth(data.crossoverMonth)),
    ),
    Figure(
      h,
      "Years to go",
      data.yearsToRetire === null ? "—" : String(tenths(data.yearsToRetire)),
    ),
    data.targetNestEgg === null
      ? null
      : MoneyFigure(h, book, "Target nest egg", data.targetNestEgg),
    MoneyFigure(h, book, "Balance now", data.lastKnownBalance),
    MoneyFigure(h, book, "Monthly income", data.lastKnownMonthlyIncome),
    MoneyFigure(h, book, "Monthly expenses", data.lastKnownMonthlyExpenses),
    Figure(
      h,
      "Historical return",
      data.historicalReturn === null ? "—" : `${tenths(data.historicalReturn * 100)}%`,
    ),
  );

export const CrossoverReport = Html.component({
  name: "CrossoverReport",
  props: ReportProps,
  model: Schema.Null,
  message: CrossoverMessage,
  reads: { book: OpenBook },
  queries: {
    ...recordQueries,
    report: {
      query: CrossoverQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, crossoverInput(explorationOf(crossoverSpec, props).settings)),
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) =>
    $.run(explore($.props.route, explorationOf(crossoverSpec, $.props), change)),
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const { accounts, groups } = recordsOf(h.queries);
    const exploration = explorationOf(crossoverSpec, h.props);
    const { scope, settings, unnamed } = exploration;

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "crossover",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          RangePicker(h, {
            frame: frameOf(settings.timeFrame, crossoverFrame()),
            onChange: changed,
          }),
          ChoicesSelect(h, {
            key: "accounts",
            props: {
              label: "Investment accounts",
              none: "All accounts",
              class: "w-auto max-w-72 min-w-36",
              items: openAccountChoices(accounts),
              value: settings.incomeAccountIds ?? [],
            },
            onEmit: { Picked: ({ values }) => changed({ incomeAccountIds: values }) },
          }),
          ChoicesSelect(h, {
            key: "categories",
            props: {
              label: "Expense categories",
              none: "All expense categories",
              class: "w-auto max-w-72 min-w-36",
              items: expenseChoices(groups),
              value: settings.expenseCategoryIds ?? [],
            },
            onEmit: { Picked: ({ values }) => changed({ expenseCategoryIds: values }) },
          }),
        ],
        filters: assumptions(h, settings),
        body: QueryBody(h, report, (data) =>
          Stack(h).children(
            figures(h, book, data),
            CrossoverGraph(h, { book, report: data, busy: report.waiting }),
          ),
        ),
      },
    });
  },
});

export const CrossoverPage = reportPage({
  name: "CrossoverPage",
  title: crossoverSpec.title,
  type: "crossover",
  report: (h, placed) => CrossoverReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, CrossoverQuery.layer)));
