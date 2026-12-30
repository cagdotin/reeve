import type { MonteCarloReport as Simulation } from "@reeve/contract/catalog";
import { monteCarloConfigFromMeta } from "@reeve/contract/monte-carlo";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook, writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { openAccountChoices } from "../assumptions.ts";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { monteCarloInput } from "../inputs.ts";
import { editPlan, PlanEdit, withBalances } from "../monte-carlo/plan.ts";
import { MonteCarloReport as MonteCarloQuery } from "../queries/MonteCarloReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { MonteCarloSettings } from "../settings.ts";
import { AboutPanel, DepletionPanel, OutcomePanel } from "./monte-carlo/outcome-panels.ts";
import { LabeledCheck } from "./monte-carlo/plan-parts.ts";
import { PlanEditor } from "./monte-carlo/PlanEditor.ts";
import { SimulationResults } from "./monte-carlo/SimulationResults.ts";
import { Stack } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

const NamedPlan = Schema.Struct({
  ...MonteCarloSettings.fields,
  name: Schema.optionalKey(Schema.String),
});

export const monteCarloSpec: ReportSpec<typeof NamedPlan.Type> = {
  title: "Monte Carlo Analysis",
  schema: NamedPlan,
  defaults: () => monteCarloConfigFromMeta(null),
  held: (definition) =>
    definition.type === "monte-carlo" ? monteCarloConfigFromMeta(definition.settings) : null,
};

const MonteCarloMessage = UiSchema.TaggedEnum({
  Renamed: { name: Schema.String },
  EditedPlan: { edit: PlanEdit },
  ToggledTodaysMoney: { todaysMoney: Schema.Boolean },
});

export const MonteCarloReport = Html.component({
  name: "MonteCarloReport",
  props: ReportProps,
  model: Schema.Struct({ todaysMoney: Schema.Boolean }),
  message: MonteCarloMessage,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    report: {
      query: MonteCarloQuery,
      args: ({ model, props, reads }) =>
        writeTo(reads.book, monteCarloInput(explorationOf(monteCarloSpec, props).unnamed, model)),
      restore: false,
    },
  },
}).make({
  init: () => ({ todaysMoney: true }),
  update: {
    Renamed: ($, { name }) =>
      $.run(explore($.props.route, explorationOf(monteCarloSpec, $.props), { name })),
    EditedPlan: ($, { edit }) => {
      const exploration = explorationOf(monteCarloSpec, $.props);
      const plan = monteCarloConfigFromMeta(exploration.unnamed);

      return $.run(explore($.props.route, exploration, editPlan(plan, edit)));
    },
    ToggledTodaysMoney: ($, { todaysMoney }) => $.evolve({ todaysMoney }),
  },
  view: (h, { todaysMoney }) => {
    const { book } = h.reads;
    const { accounts, report } = h.queries;
    const { waiting } = report;
    const exploration = explorationOf(monteCarloSpec, h.props);
    const plan = monteCarloConfigFromMeta(exploration.unnamed);

    const simulated = waiting
      ? undefined
      : Option.getOrUndefined(AsyncResult.value(report))?.config;

    const balanced = {
      ...plan,
      pots: withBalances(
        plan.pots,
        simulated === undefined ? null : monteCarloConfigFromMeta(simulated).pots,
      ),
    };

    const results = (data: Simulation) => {
      const { currentAge, returnModel } = monteCarloConfigFromMeta(data.config);

      return Stack(h).children(
        OutcomePanel(h, { book, report: data, startAge: currentAge, busy: waiting }),
        SimulationResults(h, { props: { report: data, todaysMoney, busy: waiting } }),
        DepletionPanel(h, data, currentAge),
        AboutPanel(h, returnModel),
      );
    };

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "monte-carlo",
        settings: { ...exploration.unnamed, pots: balanced.pots },
        scope: { accounts: exploration.scope },
      }),
      onEmit: { Renamed: ({ name }) => MonteCarloMessage.Renamed({ name }) },
      slots: {
        controls: LabeledCheck(h, {
          label: "Show values in today's money",
          checked: todaysMoney,
          onToggle: (checked) => MonteCarloMessage.ToggledTodaysMoney({ todaysMoney: checked }),
        }),
        body: [
          PlanEditor(h, {
            props: {
              plan: balanced,
              accounts: openAccountChoices(AsyncResult.getOrElse(accounts, () => [])),
            },
            onEmit: { Edited: ({ edit }) => MonteCarloMessage.EditedPlan({ edit }) },
          }),
          QueryBody(h, report, results),
        ],
      },
    });
  },
});

export const MonteCarloPage = reportPage({
  name: "MonteCarloPage",
  title: monteCarloSpec.title,
  type: "monte-carlo",
  report: (h, placed) => MonteCarloReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, MonteCarloQuery.layer)));
