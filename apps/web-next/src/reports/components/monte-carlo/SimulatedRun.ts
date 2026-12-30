import { monteCarloConfigFromMeta } from "@reeve/contract/monte-carlo";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowLeft } from "@reeve/ui-next/icons";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { monteCarloInput } from "../../inputs.ts";
import { runRows } from "../../monte-carlo/run-detail.ts";
import { MonteCarloReport } from "../../queries/MonteCarloReport.ts";
import { MonteCarloSettings } from "../../settings.ts";
import { CashflowGraph, PotBalancesGraph } from "../graphs/RunGraphs.ts";
import { RunYears } from "./run-years.ts";

const SimulatedRunMessage = UiSchema.TaggedEnum({ ClickedAllRuns: {} });

export const SimulatedRunEvents = UiSchema.TaggedEnum({ Closed: {} });

export const SimulatedRun = Html.component({
  name: "SimulatedRun",
  props: Schema.Struct({
    plan: MonteCarloSettings,
    todaysMoney: Schema.Boolean,
    run: Schema.Finite,
    show: Schema.Literals(["cashflow", "pots", "detail"]),
    about: Schema.String,
  }),
  model: Schema.Null,
  message: SimulatedRunMessage,
  events: SimulatedRunEvents,
  reads: { book: OpenBook },
  queries: {
    simulated: {
      query: MonteCarloReport,
      args: ({ props, reads }) =>
        writeTo(
          reads.book,
          monteCarloInput(props.plan, {
            todaysMoney: props.todaysMoney,
            captureRunDetail: props.run,
          }),
        ),
      dropPrevious: true,
      restore: false,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.emit(SimulatedRunEvents.Closed()),
  view: (h) => {
    const { about, show } = h.props;
    const { book } = h.reads;
    const plan = monteCarloConfigFromMeta(h.props.plan);

    return QueryBody(h, h.queries.simulated, (report) => {
      const rows = runRows(report);
      const options = { book, plan, rows };

      return {
        cashflow: () => CashflowGraph(h, options),
        pots: () => PotBalancesGraph(h, options),
        detail: () =>
          h.div
            .class("grid grid-cols-[minmax(0,1fr)] gap-4")
            .children(
              h.div
                .class("flex flex-wrap items-center gap-3")
                .children(
                  Button(h, { variant: "ghost" })
                    .on("click", SimulatedRunMessage.ClickedAllRuns())
                    .children(Icon(h, ArrowLeft), "All runs"),
                  h.span.class("text-sm text-muted-foreground").children(about),
                ),
              CashflowGraph(h, options),
              PotBalancesGraph(h, options),
              RunYears(h, options),
            ),
      }[show]();
    });
  },
});
