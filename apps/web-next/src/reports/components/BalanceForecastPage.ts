import type { Book } from "@reeve/contract";
import type { BalanceForecastReport as ForecastData } from "@reeve/contract/catalog";
import { addMonths, currentMonth, monthOf } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import type { Choice } from "@reeve/ui-next/choice";
import { Icon } from "@reeve/ui-next/icon";
import { CalendarRange } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { Menu } from "@reeve/ui-next/menu";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { ChoiceSelect, ChoicesSelect } from "@reeve/ui-next/select";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook, writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { Pane } from "#pane/components/Pane";
import { ScheduleRecord } from "#schedules/components/ScheduleRecord";
import { scheduleRecordLayer } from "#schedules/layers";
import { QueryBody } from "#shell/components/Page";
import { earliestMonth, earliestQuery } from "../earliest.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import {
  basisNote,
  contentNote,
  dayAt,
  firstLine,
  forecastFrame,
  forecastMode,
  forecastPresets,
  heldFrame,
  monthly,
  pointDate,
  savedForecast,
} from "../forecast.ts";
import type { ForecastWords } from "../forecast.ts";
import { earlier, later, monthChoices, withEnd, withStart } from "../frames.ts";
import type { TimeFrame } from "../frames.ts";
import { balanceForecastInput } from "../inputs.ts";
import { BalanceForecastReport as BalanceForecastQuery } from "../queries/BalanceForecastReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { forecastPane, ForecastRequestSchema } from "../request.ts";
import { BalanceForecastSettings } from "../settings.ts";
import type { BalanceForecastMeta } from "../settings.ts";
import { FilterButton, Filters } from "./filter-controls.ts";
import { LinesEditor } from "./forecast-lines.ts";
import { ForecastContributors } from "./ForecastContributors.ts";
import { ForecastGraph, SeriesSummary } from "./graphs/ForecastGraph.ts";
import { Amount, Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const balanceForecastSpec: ReportSpec<BalanceForecastMeta> = {
  title: "Balance Forecast",
  schema: BalanceForecastSettings,
  defaults: () => ({ timeFrame: forecastFrame() }),
  held: (definition) =>
    definition.type === "balance-forecast"
      ? { ...definition.settings, timeFrame: heldFrame(definition.settings) }
      : null,
};

const SOURCES = [
  { value: "schedules", label: "Scheduled transactions" },
  { value: "tracking-budget", label: "Tracking budget" },
] as const;

const GRANULARITIES = [
  { value: "Monthly", label: "Monthly" },
  { value: "Daily", label: "Daily" },
] as const;

const Y_AXES = [
  { value: "Auto", label: "Auto" },
  { value: "Zero-Based", label: "Zero-based" },
] as const;

const YEAR = 12;

const AHEAD = 24;

const ForecastMessage = UiSchema.TaggedEnum({
  Changed: { change: BalanceForecastSettings },
  PickedAccounts: { accounts: Schema.Array(Schema.String) },
  ToggledLines: {},
  RequestedSchedule: { schedule: Schema.String },
});

type Message = typeof ForecastMessage.Type;

const changed = (change: BalanceForecastMeta) => ForecastMessage.Changed({ change });

const isTracking = ({ settings }: Book) => settings.budgetType === "tracking";

interface RangeOptions {
  readonly frame: TimeFrame;
  readonly daily: boolean;
  readonly earliest: string | undefined;
  readonly latest: string;
}

const forecastRange = (h: Html.H<Message>, options: RangeOptions) => {
  const { daily, earliest, frame, latest } = options;
  const span = { start: monthOf(frame.start), end: monthOf(frame.end) };
  const now = currentMonth();

  const months = monthChoices(
    earlier(earliest ?? addMonths(now, -YEAR), span.start),
    later(later(addMonths(now, AHEAD), span.end), latest),
  );

  const presets = forecastPresets(latest);

  const dayInput = (label: string, edge: "start" | "end") =>
    TextInput(h, {
      label,
      type: "date",
      class: "w-36",
      value: dayAt(frame[edge], edge),
      onUpdate: (picked) =>
        changed(picked === "" ? {} : { timeFrame: { ...frame, [edge]: picked, mode: "static" } }),
    });

  const monthInput = (label: string, edge: "start" | "end") =>
    ChoiceSelect(h, {
      key: edge,
      props: { label, class: "w-auto min-w-28", items: months, value: span[edge] },
      onEmit: {
        Picked: ({ value }) =>
          changed({
            timeFrame: edge === "start" ? withStart(span, value) : withEnd(span, value),
          }),
      },
    });

  const input = daily ? dayInput : monthInput;

  return h.div.class("flex flex-wrap items-center gap-1.5").children(
    input(daily ? "First day" : "First month", "start"),
    h.span.class("text-muted-foreground").children("to"),
    input(daily ? "Last day" : "Last month", "end"),
    Menu(h, {
      key: "ranges",
      align: "start",
      groups: [{ id: "presets", items: presets.map(({ label }) => ({ value: label, label })) }],
      onPick: (value) => {
        const preset = presets.find(({ label }) => label === value);

        return preset === undefined
          ? undefined
          : changed({ timeFrame: { start: preset.start, end: preset.end, mode: "static" } });
      },
      trigger: (trigger) =>
        trigger({
          element: Button(h, { variant: "ghost" }).children(Icon(h, CalendarRange), "Ranges"),
        }),
    }),
  );
};

const headline = <M>(h: Html.H<M>, book: Book, line: ForecastData["lines"][number] | undefined) => {
  const ending = line?.endingPoint ?? null;
  const lowest = line?.lowestPoint ?? null;

  return ending === null
    ? null
    : h.div
        .class("grid justify-items-end gap-0.5 text-right")
        .children(
          Amount(h, book, ending.balance, { class: "font-sans text-3xl" }),
          h.span
            .class("text-sm text-muted-foreground")
            .children(`Ending balance: ${pointDate(ending.date)}`),
          lowest === null || lowest.date === ending.date
            ? null
            : h.span
                .class("text-xs text-muted-foreground")
                .children(
                  "Lowest visible point: ",
                  Amount(h, book, lowest.balance),
                  ` (${pointDate(lowest.date)})`,
                ),
        );
};

const linesLabel = (editing: boolean, comparing: boolean) => {
  if (editing) {
    return "Hide line editor";
  }

  return comparing ? "Edit lines" : "Compare lines";
};

export const BalanceForecastReport = Html.component({
  name: "BalanceForecastReport",
  props: ReportProps,
  model: Schema.Struct({ editingLines: Schema.Boolean }),
  message: ForecastMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    earliest: earliestQuery,
    report: {
      query: BalanceForecastQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(balanceForecastSpec, props);

        return writeTo(reads.book, {
          ...balanceForecastInput(settings, isTracking(reads.book)),
          scope,
        });
      },
    },
  },
}).make({
  init: () => ({ editingLines: false }),
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(balanceForecastSpec, $.props), change)),
    PickedAccounts: ($, { accounts }) => {
      const exploration = explorationOf(balanceForecastSpec, $.props);
      const { accounts: _accounts, ...settings } = exploration.settings;

      return $.run(
        explore<BalanceForecastMeta>(
          $.props.route,
          { base: exploration.base, settings },
          accounts.length === 0 ? {} : { accounts },
        ),
      );
    },
    ToggledLines: ($) => {
      const exploration = explorationOf(balanceForecastSpec, $.props);
      const { series } = forecastMode(exploration.settings, isTracking($.reads.book));
      const next = $.evolve({ editingLines: (editing) => !editing });

      return series === null
        ? next.run(
            explore($.props.route, exploration, { series: [firstLine(exploration.settings)] }),
          )
        : next;
    },
    RequestedSchedule: ($, { schedule }) =>
      $.send(Pane, forecastPane.open(ForecastRequestSchema.EditingSchedule({ schedule }))),
  },
  view: (h, { editingLines }) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const request = forecastPane.shown(h.reads.pane);
    const trackingBook = isTracking(book);
    const exploration = explorationOf(balanceForecastSpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const { conditions = [] } = settings;
    const { series, tracking } = forecastMode(settings, trackingBook);
    const frame = heldFrame(settings);
    const daily = !tracking && settings.granularity === "Daily";
    const editorId = "forecast-series-editor";
    const single = !tracking && series === null;

    const words: ForecastWords = {
      comparison: series !== null,
      tracking,
      filtered: !tracking && conditions.length > 0,
    };

    const accounts: readonly Choice[] = AsyncResult.getOrElse(h.queries.accounts, () => []).map(
      ({ id, name }) => ({ value: id, label: name }),
    );

    const latest = AsyncResult.getOrElse(report, () => null)?.forecastEndDate;

    const body = (data: ForecastData) =>
      Stack(h).children(
        series === null
          ? headline(h, book, data.lines[0])
          : SeriesSummary(h, { book, lines: data.lines }),
        data.chartData.length === 0
          ? h.p
              .class("py-16 text-center text-sm text-muted-foreground")
              .children(
                "No transactions are included in this report. Adjust your filters, accounts, or date range to see a balance projection.",
              )
          : h.div.class("contents").children(
              ForecastGraph(h, {
                book,
                report: data,
                yAxisBase: settings.yAxisBase,
                busy: report.waiting,
              }),
              h.p.class("text-xs text-muted-foreground").children(contentNote(data, words)),
              data.contributors === null
                ? null
                : ForecastContributors(h, {
                    props: { contributors: data.contributors, busy: report.waiting },
                    onEmit: {
                      RequestedSchedule: ({ schedule }) =>
                        ForecastMessage.RequestedSchedule({ schedule }),
                    },
                  }),
            ),
        tracking ? null : h.p.class("text-xs text-muted-foreground").children(basisNote(words)),
      );

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "balance-forecast",
        settings: savedForecast(unnamed, trackingBook),
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          forecastRange(h, {
            frame,
            daily,
            earliest: earliestMonth(h.queries.earliest),
            latest: latest === undefined ? addMonths(currentMonth(), AHEAD) : monthOf(latest),
          }),
          trackingBook
            ? ChoiceSelect(h, {
                key: "source",
                props: {
                  label: "Forecast source",
                  class: "w-auto min-w-28",
                  items: SOURCES,
                  value: tracking ? "tracking-budget" : "schedules",
                },
                onEmit: {
                  Picked: ({ value }) =>
                    changed(
                      value === "tracking-budget"
                        ? {
                            source: "tracking-budget",
                            granularity: "Monthly",
                            timeFrame: monthly(frame),
                          }
                        : { source: "schedules" },
                    ),
                },
              })
            : null,
          OutlineToggles(h, {
            key: "granularity",
            label: "Granularity",
            items: GRANULARITIES,
            value: daily ? "Daily" : "Monthly",
            onPick: (granularity) => {
              if (tracking) {
                return changed({});
              }

              return changed(
                granularity === "Monthly"
                  ? { granularity, timeFrame: monthly(frame) }
                  : { granularity },
              );
            },
          }),
          OutlineToggles(h, {
            key: "y-axis",
            label: "Y axis",
            items: Y_AXES,
            value: settings.yAxisBase ?? "Auto",
            onPick: (yAxisBase) => changed({ yAxisBase }),
          }),
          single
            ? ChoicesSelect(h, {
                key: "accounts",
                props: {
                  label: "Accounts",
                  none: "All accounts",
                  class: "w-auto max-w-72 min-w-36",
                  items: accounts,
                  value: settings.accounts ?? [],
                },
                onEmit: {
                  Picked: ({ values }) => ForecastMessage.PickedAccounts({ accounts: values }),
                },
              })
            : null,
          single ? FilterButton(h, settings, changed) : null,
          tracking
            ? null
            : Button(h, { variant: "outline" })
                .attrs({
                  "aria-expanded": editingLines ? "true" : "false",
                  "aria-controls": editorId,
                })
                .on("click", ForecastMessage.ToggledLines())
                .children(linesLabel(editingLines, series !== null)),
        ],
        filters: single ? Filters(h, settings, changed) : h.div.class("contents"),
        body: [
          request === null
            ? null
            : ScheduleRecord(h, {
                key: `schedule:${h.reads.pane.opened}`,
                props: { schedule: request.schedule },
              }),
          series !== null && editingLines
            ? LinesEditor(h, {
                id: editorId,
                series,
                accounts,
                onChange: (next) => changed({ series: next }),
              })
            : null,
          QueryBody(h, report, body),
        ],
      },
    });
  },
});

export const BalanceForecastPage = reportPage({
  name: "BalanceForecastPage",
  title: balanceForecastSpec.title,
  type: "balance-forecast",
  report: (h, placed) => BalanceForecastReport(h, placed),
}).pipe(
  Component.provide(Layer.mergeAll(reportLayer, scheduleRecordLayer, BalanceForecastQuery.layer)),
);
