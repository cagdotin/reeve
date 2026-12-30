import { MonteCarloReport } from "@reeve/contract/catalog";
import { Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronLeft, ChevronRight } from "@reeve/ui-next/icons";
import { OpenBook } from "#books/components/OpenBook";
import { rankOf, RUN_PERCENTILES, runsPage, SORT_ORDERS } from "../../monte-carlo/runs.ts";
import { pickFrom } from "../pick-from.ts";
import { Amount } from "../report-parts.ts";

const RunsSchema = Schema.Struct(
  Struct.pick(MonteCarloReport.fields, [
    "rankedRuns",
    "endingBalances",
    "depletionYearBySimulation",
    "totalWithdrawnBySimulation",
  ]),
);

const OrderSchema = Schema.Literals(["worst-first", "best-first"]);

const RunsTableMessage = UiSchema.TaggedEnum({
  PickedOrder: { order: OrderSchema },
  PickedPercentile: { percentile: Schema.Finite },
  ClickedPage: { page: Schema.Finite },
  ClickedRun: { run: Schema.Finite },
});

export const RunsTableEvents = UiSchema.TaggedEnum({ Opened: { run: Schema.Finite } });

const JUMPS = [{ value: "", label: "Jump to..." }, ...RUN_PERCENTILES];

const COLUMNS = [
  { label: "Rank", class: "h-8 w-20 px-3 text-left font-normal" },
  { label: "Outcome", class: "h-8 px-3 text-left font-normal" },
  { label: "Ending balance", class: "h-8 px-3 text-right font-normal" },
  { label: "Total withdrawn", class: "h-8 px-3 text-right font-normal" },
];

export const RunsTable = Html.component({
  name: "RunsTable",
  props: Schema.Struct({ runs: RunsSchema, startAge: Schema.Finite }),
  model: Schema.Struct({
    order: OrderSchema,
    page: Schema.Finite,
    highlighted: Schema.NullOr(Schema.Finite),
  }),
  message: RunsTableMessage,
  events: RunsTableEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ order: "worst-first", page: 0, highlighted: null }),
  update: {
    PickedOrder: ($, { order }) => $.set({ order, page: 0, highlighted: null }),
    PickedPercentile: ($, { percentile }) => {
      const { page, rank } = rankOf(percentile, $.props.runs.rankedRuns.length, $.model.order);

      return $.evolve({ page, highlighted: rank });
    },
    ClickedPage: ($, { page }) => $.evolve({ page, highlighted: null }),
    ClickedRun: ($, { run }) => $.emit(RunsTableEvents.Opened({ run })),
  },
  view: (h, model) => {
    const { runs, startAge } = h.props;
    const { page, pages, rows, shown } = runsPage(runs, { ...model, startAge });

    return h.div.class("grid gap-3").children(
      h.div.class("flex flex-wrap items-center justify-between gap-2").children(
        h.span.class("text-sm text-muted-foreground").children(shown),
        h.div.class("flex flex-wrap items-center gap-2").children(
          pickFrom(h, {
            label: "Jump to",
            items: JUMPS,
            value: "",
            onPick: (percentile) =>
              percentile === ""
                ? undefined
                : RunsTableMessage.PickedPercentile({ percentile: Number(percentile) }),
          }),
          pickFrom(h, {
            label: "Sort order",
            items: SORT_ORDERS,
            value: model.order,
            onPick: (order) => RunsTableMessage.PickedOrder({ order }),
          }),
        ),
      ),
      h.div.class("overflow-hidden rounded-lg border").children(
        h.table.class("w-full text-[13px]").children(
          h.thead
            .class("bg-muted/60 text-xs text-muted-foreground")
            .children(
              h.tr.children(
                COLUMNS.map((column) =>
                  h.th.key(column.label).class(column.class).children(column.label),
                ),
              ),
            ),
          h.tbody.children(
            rows.map(({ ending, outcome, rank, run, withdrawn }) =>
              h.tr
                .key(String(run))
                .class(
                  cn(
                    "cursor-pointer border-t hover:bg-row-hover",
                    model.highlighted === rank && "bg-accent",
                  ),
                )
                .children(
                  h.td.class("h-8 px-3 tabular-nums").children(
                    h.button
                      .class("underline-offset-2 hover:underline")
                      .attrs({ type: "button", "aria-label": `Open run ranked ${rank + 1}` })
                      .on("click", RunsTableMessage.ClickedRun({ run }))
                      .children(String(rank + 1)),
                  ),
                  h.td
                    .class(
                      cn(
                        "px-3",
                        ending === null ? "text-destructive-foreground" : "text-success-foreground",
                      ),
                    )
                    .children(outcome),
                  h.td
                    .class("px-3 text-right")
                    .children(ending === null ? "-" : Amount(h, h.reads.book, ending)),
                  h.td.class("px-3 text-right").children(Amount(h, h.reads.book, withdrawn)),
                ),
            ),
          ),
        ),
      ),
      h.div.class("flex items-center justify-end gap-2").children(
        Button(h, { variant: "outline", disabled: page === 0 })
          .on("click", RunsTableMessage.ClickedPage({ page: page - 1 }))
          .children(Icon(h, ChevronLeft), "Previous"),
        h.span.class("text-sm text-muted-foreground").children(`Page ${page + 1} of ${pages}`),
        Button(h, { variant: "outline", disabled: page >= pages - 1 })
          .on("click", RunsTableMessage.ClickedPage({ page: page + 1 }))
          .children("Next", Icon(h, ChevronRight)),
      ),
    );
  },
});
