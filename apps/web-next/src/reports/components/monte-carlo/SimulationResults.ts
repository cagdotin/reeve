import { MonteCarloReport } from "@reeve/contract/catalog";
import { monteCarloConfigFromMeta } from "@reeve/contract/monte-carlo";
import { Equal, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { OpenBook } from "#books/components/OpenBook";
import {
  RUN_PERCENTILES,
  runAbout,
  runAt,
  scenarioNote,
  SCENARIOS,
} from "../../monte-carlo/runs.ts";
import { MonteCarloSettings } from "../../settings.ts";
import { MonteCarloGraph } from "../graphs/MonteCarloGraph.ts";
import { pickFrom } from "../pick-from.ts";
import { Panel } from "./outcome-panels.ts";
import { RunsTable } from "./RunsTable.ts";
import { SimulatedRun } from "./SimulatedRun.ts";

const ViewSchema = Schema.Literals(["chart", "cashflow", "pots", "runs"]);

const ScenarioSchema = Schema.Literals(SCENARIOS.map(({ value }) => value));

const VIEWS = [
  { value: "chart", label: "Chart" },
  { value: "cashflow", label: "Cashflow" },
  { value: "pots", label: "Pots" },
  { value: "runs", label: "Runs" },
] as const;

const TITLES = {
  chart: "Portfolio performance",
  cashflow: "Cashflow",
  pots: "Pot balances",
  runs: "Simulation runs",
};

const RUN_NOTES = {
  cashflow:
    "Money flowing in and out each year of this simulated run: withdrawals and income above zero; planned spending, tax, contributions and money saved into the surplus pot below.",
  pots: "What each pot was worth at the end of every year of this simulated run, stacked to the plan's total - locked pots and the surplus pot included.",
};

const ResultsMessage = UiSchema.TaggedEnum({
  PickedView: { view: ViewSchema },
  PickedScenario: { scenario: ScenarioSchema },
  PickedPercentile: { percentile: Schema.String },
  OpenedRun: { run: Schema.Finite },
  ClosedRun: {},
});

export const SimulationResults = Html.component({
  name: "SimulationResults",
  props: Schema.Struct({
    report: MonteCarloReport,
    todaysMoney: Schema.Boolean,
    busy: Schema.Boolean,
  }),
  model: Schema.Struct({
    view: ViewSchema,
    scenario: ScenarioSchema,
    percentile: Schema.String,
    opened: Schema.NullOr(Schema.Struct({ plan: MonteCarloSettings, run: Schema.Finite })),
  }),
  message: ResultsMessage,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ view: "chart", scenario: "all", percentile: "0.5", opened: null }),
  update: {
    PickedView: ($, { view }) => $.evolve({ view, opened: null }),
    PickedScenario: ($, { scenario }) => $.evolve({ scenario }),
    PickedPercentile: ($, { percentile }) => $.evolve({ percentile }),
    OpenedRun: ($, { run }) => $.evolve({ opened: { plan: $.props.report.config, run } }),
    ClosedRun: ($) => $.evolve({ opened: null }),
  },
  view: (h, { opened, percentile, scenario, view }) => {
    const { busy, report, todaysMoney } = h.props;
    const { currentAge } = monteCarloConfigFromMeta(report.config);
    const note = scenarioNote(scenario, report.simulationCount);

    const simulated = (run: number, show: "cashflow" | "pots" | "detail") =>
      SimulatedRun(h, {
        key: show,
        props: {
          plan: report.config,
          todaysMoney,
          run,
          show,
          about: runAbout(report, run, currentAge),
        },
        onEmit: { Closed: () => ResultsMessage.ClosedRun() },
      });

    const single = (show: "cashflow" | "pots") => [
      h.p.class("text-sm text-muted-foreground").children(RUN_NOTES[show]),
      simulated(runAt(report.rankedRuns, Number(percentile)), show),
    ];

    const runs = () =>
      opened !== null && Equal.equals(opened.plan, report.config)
        ? simulated(opened.run, "detail")
        : RunsTable(h, {
            props: { runs: report, startAge: currentAge },
            onEmit: { Opened: ({ run }) => ResultsMessage.OpenedRun({ run }) },
          });

    const choice = {
      chart: () =>
        pickFrom(h, {
          label: "Scenario",
          items: SCENARIOS,
          value: scenario,
          onPick: (picked) => ResultsMessage.PickedScenario({ scenario: picked }),
        }),
      cashflow: () => percentiles(),
      pots: () => percentiles(),
      runs: () => null,
    };

    const percentiles = () =>
      pickFrom(h, {
        label: "Run",
        items: RUN_PERCENTILES,
        value: percentile,
        onPick: (picked) => ResultsMessage.PickedPercentile({ percentile: picked }),
      });

    const shown = {
      chart: () => [
        note === null ? null : h.p.class("text-sm text-muted-foreground").children(note),
        MonteCarloGraph(h, {
          book: h.reads.book,
          bands: report.percentileBands,
          startAge: currentAge,
          worstRunPath: report.worstRunPath,
          scenario,
          busy,
        }),
      ],
      cashflow: () => single("cashflow"),
      pots: () => single("pots"),
      runs: () => [runs()],
    };

    return Panel(h).children(
      h.div.class("flex flex-wrap items-center justify-between gap-2").children(
        h.div.class("flex flex-wrap items-center gap-3").children(
          h.h2.class("text-sm font-semibold").children(TITLES[view]),
          OutlineToggles(h, {
            key: "view",
            label: "Results view",
            items: VIEWS,
            value: view,
            onPick: (picked) => ResultsMessage.PickedView({ view: picked }),
          }),
        ),
        choice[view](),
      ),
      h.div.key(view).class("contents").children(shown[view]()),
    );
  },
});
