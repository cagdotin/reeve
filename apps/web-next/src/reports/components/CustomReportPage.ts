import type { Book } from "@reeve/contract";
import { NotFound } from "@reeve/contract";
import type { CustomReportResult, SavedReportInfo } from "@reeve/contract/catalog";
import { SavedReport } from "@reeve/contract/catalog";
import { monthOf } from "@reeve/contract/rules";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { IconToggles } from "@reeve/ui-next/icon-toggles";
import {
  ChartArea,
  ChartBar,
  ChartBarStacked,
  ChartLine,
  ChartPie,
  ChevronDown,
  Table,
} from "@reeve/ui-next/icons";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook, writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { Page, QueryBody } from "#shell/components/Page";
import { amountOf } from "../custom.ts";
import type { GraphType } from "../custom.ts";
import {
  CustomChange,
  customExploration,
  fromMonth,
  GRAPH_LABELS,
  graphOf,
  GRAPHS,
  INTERVAL_NOUNS,
  RANGES,
  staticMonths,
  toMonth,
  withGraph,
  withMode,
} from "../custom-options.ts";
import type { CustomChangeMeta, CustomMeta } from "../custom-options.ts";
import { exploredSearch } from "../exploration.ts";
import { changeCustomSearch, CustomRoute } from "../explore-custom.ts";
import { rangeLabel } from "../labels.ts";
import { GetSavedReport } from "../queries/GetSavedReport.ts";
import { RunCustomReport } from "../queries/RunCustomReport.ts";
import { reportLayer } from "../report-layer.ts";
import { DeleteCustomReport } from "../services/DeleteCustomReport.ts";
import { CustomOptions } from "./CustomOptions.ts";
import { FilterButton, Filters } from "./filter-controls.ts";
import { CustomGraph } from "./graphs/CustomGraph.ts";
import { CustomTable } from "./graphs/CustomTable.ts";
import { MissingReportAlert } from "./MissingReportAlert.ts";
import { pickFrom } from "./pick-from.ts";
import { Figures, HEADLINE, MoneyFigure } from "./report-parts.ts";
import { ReportSelector } from "./ReportSelector.ts";
import { ScopeAlert } from "./scope-alert.ts";
import { SaveCustomReport } from "./SaveCustomReport.ts";

const GRAPH_ICONS = {
  TableGraph: Table,
  BarGraph: ChartBar,
  AreaGraph: ChartArea,
  DonutGraph: ChartPie,
  LineGraph: ChartLine,
  StackedBarGraph: ChartBarStacked,
};

const CustomMessage = UiSchema.TaggedEnum({
  Changed: { change: CustomChange },
  ClickedSavedAccounts: {},
});

type Message = typeof CustomMessage.Type;

const changed = (change: CustomChangeMeta) => CustomMessage.Changed({ change });

const dates = (h: Html.H<Message>, settings: CustomMeta) => {
  const { dateRange, endDate, isDateStatic, startDate } = settings;

  const kind = Button(h, { variant: isDateStatic ? "outline" : "secondary" })
    .on("click", changed({ isDateStatic: !isDateStatic }))
    .children(isDateStatic ? "Static" : "Live");

  if (!isDateStatic) {
    return [
      kind,
      pickFrom(h, {
        label: "Range",
        items: RANGES,
        value: dateRange,
        onPick: (picked) => changed({ dateRange: picked }),
      }),
    ];
  }

  const items = staticMonths(settings);

  return [
    kind,
    pickFrom(h, {
      label: "From",
      items,
      value: monthOf(startDate),
      onPick: (month) => changed(fromMonth(month)),
    }),
    h.span.class("text-muted-foreground").children("to"),
    pickFrom(h, {
      label: "To",
      items,
      value: monthOf(endDate),
      onPick: (month) => changed(toMonth(month)),
    }),
  ];
};

const result = <M>(
  h: Html.H<M>,
  options: {
    readonly book: Book;
    readonly report: CustomReportResult;
    readonly settings: CustomMeta;
    readonly graph: GraphType;
    readonly busy: boolean;
  },
) => {
  const { book, busy, graph, report, settings } = options;
  const { balanceType, groupBy, interval, mode } = settings;
  const total = amountOf(report, balanceType);
  const average = Math.round(total / Math.max(report.intervals.length, 1));
  const range = rangeLabel(report.start, report.end);

  return h.div
    .class("grid min-w-0 content-start gap-4")
    .children(
      Figures(h).children(
        MoneyFigure(h, book, `${balanceType} · ${range}`, total, { class: HEADLINE }),
        MoneyFigure(h, book, `Average per ${INTERVAL_NOUNS[interval]}`, average),
      ),
      graph === "TableGraph"
        ? CustomTable(h, { book, report, mode, groupBy, balanceType })
        : h.div
            .class("h-96")
            .children(CustomGraph(h, { book, report, mode, graph, groupBy, balanceType, busy })),
    );
};

export const CustomReportBuilder = Html.component({
  name: "CustomReportBuilder",
  props: Schema.Struct({
    route: CustomRoute,
    saved: Schema.NullOr(SavedReport),
    missing: Schema.Boolean,
  }),
  model: Schema.Null,
  message: CustomMessage,
  reads: { book: OpenBook },
  queries: {
    accounts: {
      query: ListAccounts,
      args: ({ props, reads }) =>
        props.route.search.scope?.mode === "selected" ? inBook(reads.book, {}) : undefined,
    },
    report: {
      query: RunCustomReport,
      args: ({ props, reads }) => {
        const { scope, settings } = customExploration(props.route, props.saved);

        return writeTo(reads.book, { ...settings, scope });
      },
    },
  },
}).make({
  init: () => null,
  update: {
    Changed: ($, { change }) => {
      const { route, saved } = $.props;
      const explore = exploredSearch(customExploration(route, saved), change);

      return $.run(changeCustomSearch(route, { explore }));
    },
    ClickedSavedAccounts: ($) => $.run(changeCustomSearch($.props.route, { scope: undefined })),
  },
  view: (h) => {
    const { missing, route, saved } = h.props;
    const { report } = h.queries;
    const { dirty, explored, scope, settings } = customExploration(route, saved);
    const graph = graphOf(settings);
    const name = saved?.name ?? "New custom report";

    return Page(h, {
      title: name,
      context: ReportSelector(h, { props: { name, route } }),
      actions: SaveCustomReport(h, { props: { route, saved, dirty, settings, scope } }),
      children: [
        missing ? MissingReportAlert(h) : null,
        explored === null
          ? null
          : ScopeAlert(h, {
              explored,
              accounts: h.queries.accounts,
              onReset: CustomMessage.ClickedSavedAccounts(),
            }),
        h.div.class("grid gap-2 pt-1 pb-4").children(
          h.div.class("flex flex-wrap items-center gap-2").children(
            ...dates(h, settings),
            FilterButton(h, settings, changed),
            IconToggles(h, {
              class: "ms-auto",
              items: GRAPHS[settings.mode].map((value) => ({
                value,
                label: GRAPH_LABELS[value],
                icon: GRAPH_ICONS[value],
              })),
              value: graph,
              onPick: (picked) => changed(withGraph(settings, picked)),
            }),
          ),
          Filters(h, settings, changed),
        ),
        h.div.class("grid grid-cols-[minmax(0,1fr)] gap-5").children(
          h.div.class("grid gap-5 lg:grid-cols-[14rem_1fr]").children(
            CustomOptions(h, {
              settings,
              onChange: changed,
              onMode: (mode) => changed(withMode(settings, mode)),
            }),
            QueryBody(h, report, (data) =>
              result(h, {
                book: h.reads.book,
                report: data,
                settings,
                graph,
                busy: report.waiting,
              }),
            ),
          ),
        ),
      ],
    });
  },
});

const TITLE = "Custom report";

const isNotFound = Schema.is(NotFound);

const customOf = (info: SavedReportInfo): SavedReport | null =>
  "definition" in info && info.definition.type === "custom" ? info : null;

export const CustomReportPageNoDeps = Html.component({
  name: "CustomReportPage",
  props: Schema.Struct({ route: CustomRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    saved: {
      query: GetSavedReport,
      args: ({ props, reads }) =>
        props.route.search.id === undefined
          ? undefined
          : { params: { book: reads.book.id, id: props.route.search.id } },
      dropPrevious: true,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const { saved: found } = h.queries;

    const builder = (saved: SavedReport | null, missing: boolean) =>
      CustomReportBuilder(h, { key: saved?.id ?? "new", props: { route, saved, missing } });

    if (route.search.id === undefined) {
      return builder(null, false);
    }

    if (Option.exists(AsyncResult.error(found), isNotFound)) {
      return builder(null, true);
    }

    return Option.match(AsyncResult.value(found), {
      onSome: (info) => {
        const saved = customOf(info);

        return builder(saved, saved === null);
      },
      onNone: () =>
        Page(h, {
          title: TITLE,
          context: ReportSelector(h, { props: { name: TITLE, route } }),
          actions: Button(h, { variant: "ghost", disabled: true }).children(
            "Save",
            Icon(h, ChevronDown),
          ),
          children: [QueryBody(h, found, () => h.div)],
        }),
    });
  },
});

export const CustomReportPage = CustomReportPageNoDeps.pipe(
  Component.provide(Layer.merge(reportLayer, DeleteCustomReport.layer)),
);
