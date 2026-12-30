import type { Book } from "@reeve/contract";
import type { SummaryReport as SummaryData } from "@reeve/contract/catalog";
import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { summaryInput } from "../inputs.ts";
import { hundredths, rangeLabel } from "../labels.ts";
import { SummaryReport as SummaryQuery } from "../queries/SummaryReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { SummarySettings } from "../settings.ts";
import type { SummaryMeta } from "../settings.ts";
import { CONTENTS, DIVISOR_LABELS } from "../summary.ts";
import type { SummaryContent } from "../summary.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { Figure, Stack, SummaryValue } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

export const summarySpec: ReportSpec<SummaryMeta> = {
  title: "Summary",
  schema: SummarySettings,
  defaults: () => ({ timeFrame: liveFrame(), content: { type: "sum" } }),
  held: (definition) => (definition.type === "summary" ? definition.settings : null),
};

const SummaryMessage = UiSchema.TaggedEnum({ Changed: { change: SummarySettings } });

type Message = typeof SummaryMessage.Type;

const changed = (change: SummaryMeta) => SummaryMessage.Changed({ change });

const FIGURE_SIZE = 18;

const divisor = (h: Html.H<Message>, content: SummaryContent) =>
  h.div.class("flex flex-wrap items-center gap-2 text-sm").children(
    h.span.class("text-muted-foreground").children("Divided by"),
    Filters(
      h,
      {
        conditions: content.divisorConditions ?? [],
        conditionsOp: content.divisorConditionsOp ?? "and",
      },
      ({ conditions, conditionsOp }) =>
        changed({
          content: {
            ...content,
            divisorConditions: conditions,
            divisorConditionsOp: conditionsOp,
          },
        }),
      { adds: true, key: "divisor" },
    ),
    h.div.class("ms-2 flex items-center gap-1.5 text-muted-foreground").children(
      Checkbox(h, {
        key: "all-time",
        label: "Divisor over all time",
        checked: content.divisorAllTimeDateRange ?? false,
        onToggle: (divisorAllTimeDateRange) =>
          changed({ content: { ...content, divisorAllTimeDateRange } }),
      }),
      "Divisor over all time",
    ),
  );

const result = <M>(h: Html.H<M>, book: Book, data: SummaryData, { type }: SummaryContent) => {
  const percentage = type === "percentage";

  return Stack(h).children(
    h.div
      .class("grid min-h-64 place-items-center rounded-xl border bg-card p-8")
      .children(
        h.div
          .class("grid justify-items-center gap-2")
          .children(
            SummaryValue(h, { book, value: data.total, percentage }),
            h.span
              .class("text-xs text-muted-foreground")
              .children(rangeLabel(data.start, data.end)),
          ),
      ),
    type === "sum"
      ? null
      : h.div.class("flex flex-wrap gap-8").children(
          Figure(
            h,
            percentage ? "Matching" : "Sum",
            SummaryValue(h, {
              book,
              value: data.dividend,
              percentage: false,
              size: FIGURE_SIZE,
            }),
          ),
          Figure(
            h,
            DIVISOR_LABELS[type],
            percentage
              ? SummaryValue(h, {
                  book,
                  value: data.divisor,
                  percentage: false,
                  size: FIGURE_SIZE,
                })
              : String(hundredths(data.divisor)),
          ),
        ),
  );
};

export const SummaryReport = Html.component({
  name: "SummaryReport",
  props: ReportProps,
  model: Schema.Null,
  message: SummaryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: SummaryQuery,
      args: ({ props, reads }) => {
        const { scope, settings } = explorationOf(summarySpec, props);

        return writeTo(reads.book, { ...summaryInput(settings), scope });
      },
    },
  },
}).make({
  init: () => null,
  update: ($, { change }) =>
    $.run(explore($.props.route, explorationOf(summarySpec, $.props), change)),
  view: (h) => {
    const { report } = h.queries;
    const exploration = explorationOf(summarySpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const content: SummaryContent = settings.content ?? { type: "sum" };

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "summary",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          h.span.class("ms-auto flex items-center gap-2").children(
            ChoiceSelect(h, {
              key: "content",
              props: {
                label: "Show",
                class: "w-auto min-w-28",
                items: CONTENTS,
                value: content.type,
              },
              onEmit: {
                Picked: ({ value }) => {
                  const picked = CONTENTS.find((each) => each.value === value);

                  return picked === undefined
                    ? undefined
                    : changed({ content: { ...content, type: picked.value } });
                },
              },
            }),
          ),
        ],
        filters: [
          Filters(h, settings, changed),
          content.type === "percentage" ? divisor(h, content) : null,
        ],
        body: QueryBody(h, report, (data) => result(h, h.reads.book, data, content)),
      },
    });
  },
});

export const SummaryPage = reportPage({
  name: "SummaryPage",
  title: summarySpec.title,
  type: "summary",
  report: (h, placed) => SummaryReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, SummaryQuery.layer)));
