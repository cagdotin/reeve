import type { SpendingReport as SpendingData } from "@reeve/contract/catalog";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { indent } from "@reeve/ui-next/choice";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { monthLabel } from "#components/months";
import { Pane } from "#pane/components/Pane";
import { recordEditorLayer } from "#register/layers";
import { categoryChoices } from "#rules/choices";
import { QueryBody } from "#shell/components/Page";
import { earliestMonth, earliestQuery } from "../earliest.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { monthChoices } from "../frames.ts";
import { spendingInput } from "../inputs.ts";
import { shortMonth } from "../labels.ts";
import { SpendingReport as SpendingQuery } from "../queries/SpendingReport.ts";
import { SpendingTransactions } from "../queries/SpendingTransactions.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { SpendingFigureSchema, spendingPane, SpendingRequestSchema } from "../request.ts";
import { SpendingSettings } from "../settings.ts";
import type { SpendingMeta } from "../settings.ts";
import { averageKey, AVERAGES, comparisonLabel, spendingFigures } from "../spending.ts";
import { FilterButton, Filters } from "./filter-controls.ts";
import { SpendingGraph } from "./graphs/SpendingGraph.ts";
import { Amount, DataTable, Figures, HEADLINE, MoneyFigure, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";
import { SpendingRecords } from "./SpendingRecords.ts";

export const spendingSpec: ReportSpec<SpendingMeta> = {
  title: "Monthly Spending",
  schema: SpendingSettings,
  defaults: () => ({ isLive: true, mode: "single-month" }),
  held: (definition) => (definition.type === "spending" ? definition.settings : null),
};

const MODES = [
  { value: "single-month", label: "Single month" },
  { value: "budget", label: "Budgeted" },
  { value: "average", label: "Average" },
] as const;

const YEAR = 12;

const SpendingMessage = UiSchema.TaggedEnum({
  Changed: { change: SpendingSettings },
  ClickedFigure: { figure: SpendingFigureSchema },
});

type Message = typeof SpendingMessage.Type;

const changed = (change: SpendingMeta) => SpendingMessage.Changed({ change });

interface ComparedMonths {
  readonly compare: string;
  readonly compareTo: string;
}

const comparedMonths = (settings: SpendingMeta, data: SpendingData | null): ComparedMonths => ({
  compare: data?.compare ?? settings.compare ?? currentMonth(),
  compareTo: data?.compareTo ?? settings.compareTo ?? addMonths(currentMonth(), -1),
});

const controls = (
  h: Html.H<Message>,
  settings: SpendingMeta,
  months: ComparedMonths,
  earliest: string | undefined,
) => {
  const { isLive = true, mode = "single-month" } = settings;
  const items = monthChoices(earliest ?? addMonths(currentMonth(), -YEAR), currentMonth());

  const monthSelect = (
    key: string,
    label: string,
    value: string,
    change: "compare" | "compareTo",
  ) =>
    ChoiceSelect(h, {
      key,
      props: { label, class: "w-auto min-w-28", items, value },
      onEmit: {
        Picked: ({ value: picked }) => changed({ isLive: false, ...months, [change]: picked }),
      },
    });

  const said = (text: string) =>
    h.span.key(text).class("text-sm text-muted-foreground").children(text);

  return [
    Button(h, { variant: isLive ? "secondary" : "outline" })
      .on("click", changed(isLive ? { isLive: false, ...months } : { isLive: true }))
      .children(isLive ? "Live" : "Static"),
    said("Compare"),
    monthSelect("compare", "Compare", months.compare, "compare"),
    mode === "single-month" ? said("to") : null,
    mode === "single-month"
      ? monthSelect("compare-to", "Compare to", months.compareTo, "compareTo")
      : null,
    OutlineToggles(h, {
      key: "mode",
      label: "Compare with",
      items: MODES,
      value: mode,
      onPick: (picked) => changed({ mode: picked }),
    }),
    mode === "average"
      ? ChoiceSelect(h, {
          key: "average",
          props: {
            label: "Average of",
            class: "w-auto min-w-28",
            items: AVERAGES.map(({ label, value }) => ({ value, label })),
            value: averageKey(settings.averageRange),
          },
          onEmit: {
            Picked: ({ value }) => {
              const picked = AVERAGES.find((each) => each.value === value);

              return picked === undefined ? undefined : changed({ averageRange: picked.range });
            },
          },
        })
      : null,
    FilterButton(h, settings, changed),
  ];
};

export const SpendingReport = Html.component({
  name: "SpendingReport",
  props: ReportProps,
  model: Schema.Null,
  message: SpendingMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    earliest: earliestQuery,
    report: {
      query: SpendingQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(spendingSpec, props);

        return writeTo(reads.book, { ...spendingInput(settings), scope });
      },
    },
  },
}).make({
  init: () => null,
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(spendingSpec, $.props), change)),
    ClickedFigure: ($, { figure }) =>
      $.send(Pane, spendingPane.open(SpendingRequestSchema.Listing({ figure }))),
  },
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(spendingSpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const { conditions = [], conditionsOp = "and", mode = "single-month" } = settings;
    const request = spendingPane.shown(h.reads.pane);

    const depths = new Map(
      categoryChoices(AsyncResult.getOrElse(h.queries.categories, () => [])).map(
        ({ depth, value }) => [value, depth],
      ),
    );

    const figureCell = (
      category: SpendingData["categories"][number],
      amount: number,
      month: string,
    ) =>
      amount === 0
        ? Amount(h, book, amount)
        : h.button
            .class(
              "cursor-pointer rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
            )
            .attrs({
              type: "button",
              "aria-label": `${category.name}, ${monthLabel(month)}, ${money(book, amount)}, show transactions`,
            })
            .on(
              "click",
              SpendingMessage.ClickedFigure({
                figure: { category: { id: category.id, name: category.name }, month },
              }),
            )
            .children(Amount(h, book, amount));

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "spending",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: controls(
          h,
          settings,
          comparedMonths(
            settings,
            AsyncResult.getOrElse(report, () => null),
          ),
          earliestMonth(h.queries.earliest),
        ),
        filters: Filters(h, settings, changed),
        body: [
          request === null
            ? null
            : SpendingRecords(h, {
                key: "records",
                props: { request, conditions, conditionsOp, scope },
              }),
          QueryBody(h, report, (data) => {
            const figures = spendingFigures(data, mode);
            const toDate = data.compare === currentMonth() ? " MTD" : "";

            return Stack(h).children(
              Figures(h).children(
                MoneyFigure(
                  h,
                  book,
                  `Spent ${shortMonth(data.compare)}${toDate}`,
                  figures.compare,
                  { class: HEADLINE },
                ),
                MoneyFigure(h, book, `${comparisonLabel(mode, data)}${toDate}`, figures.other),
                MoneyFigure(h, book, "Difference", -figures.difference, { tone: "balance" }),
              ),
              SpendingGraph(h, { book, report: data, mode, busy: report.waiting }),
              DataTable(h, {
                book,
                rows: data.categories,
                rowKey: ({ id }) => id,
                columns: [
                  {
                    key: "name",
                    label: "Category",
                    value: ({ id, name }) => h.span.style(indent(depths.get(id))).children(name),
                  },
                  {
                    key: "compare",
                    label: shortMonth(data.compare),
                    end: true,
                    value: (category) => figureCell(category, category.compare, data.compare),
                  },
                  {
                    key: "compareTo",
                    label: shortMonth(data.compareTo),
                    end: true,
                    value: (category) => figureCell(category, category.compareTo, data.compareTo),
                  },
                  { key: "average", label: "Average", money: ({ average }) => average },
                  {
                    key: "budgeted",
                    label: "Budgeted",
                    tone: "none",
                    money: ({ budgeted }) => budgeted,
                  },
                ],
              }),
            );
          }),
        ],
      },
    });
  },
});

export const SpendingPage = reportPage({
  name: "SpendingPage",
  title: spendingSpec.title,
  type: "spending",
  report: (h, placed) => SpendingReport(h, placed),
}).pipe(
  Component.provide(
    Layer.mergeAll(reportLayer, recordEditorLayer, SpendingQuery.layer, SpendingTransactions.layer),
  ),
);
