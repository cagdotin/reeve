import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, Trash2 } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { TextArea } from "@reeve/ui-next/textarea";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportPropsValue, ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import {
  FORMULA_FUNCTIONS,
  formulaText,
  withNewQuery,
  withoutQuery,
  withQuery,
} from "../formula.ts";
import type { FormulaQueries, FormulaQuery } from "../formula.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { EvaluateFormula } from "../queries/EvaluateFormula.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { FormulaSettings } from "../settings.ts";
import { Filters } from "./filter-controls.ts";
import { ReportShell } from "./ReportShell.ts";
import { TimeFramePicker } from "./TimeFramePicker.ts";

const NamedFormula = Schema.Struct({
  ...FormulaSettings.fields,
  name: Schema.optionalKey(Schema.String),
});

export const formulaSpec: ReportSpec<typeof NamedFormula.Type> = {
  title: "Formula",
  schema: NamedFormula,
  defaults: () => ({ formula: "=1+1", queries: {} }),
  held: (definition) => (definition.type === "formula" ? definition.settings : null),
};

const FormulaMessage = UiSchema.TaggedEnum({
  Changed: { change: NamedFormula },
  UpdatedFormula: { text: Schema.String },
  LeftFormula: {},
  UpdatedQueryName: { text: Schema.String },
  SubmittedQuery: {},
});

type Message = typeof FormulaMessage.Type;

const queriesOf = (props: Pick<ReportPropsValue, "route" | "saved">) =>
  explorationOf(formulaSpec, props).settings.queries ?? {};

const queryCard = (
  h: Html.H<Message>,
  queries: FormulaQueries,
  name: string,
  query: FormulaQuery,
) => {
  const changed = (change: FormulaQuery) =>
    FormulaMessage.Changed({ change: { queries: withQuery(queries, name, change) } });

  return h.div
    .key(name)
    .class("grid gap-2 rounded-lg border p-3")
    .children(
      h.div.class("flex items-center gap-2").children(
        h.code.class("rounded bg-muted px-1.5 py-0.5 text-xs").children(`QUERY("${name}")`),
        Button(h, { variant: "ghost", size: "icon", class: "ms-auto" })
          .attr("aria-label", `Delete query ${name}`)
          .on("click", FormulaMessage.Changed({ change: { queries: withoutQuery(queries, name) } }))
          .children(Icon(h, Trash2)),
      ),
      TimeFramePicker(h, {
        key: `${name}:range`,
        props: { frame: frameOf(query.timeFrame, liveFrame()) },
        onEmit: { Picked: ({ frame }) => changed({ timeFrame: frame }) },
      }),
      Filters(h, query, changed, { adds: true, key: `${name}:filters` }),
    );
};

export const FormulaReport = Html.component({
  name: "FormulaReport",
  props: ReportProps,
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String), queryName: Schema.String }),
  message: FormulaMessage,
  reads: { book: OpenBook },
  queries: {
    result: {
      query: EvaluateFormula,
      args: ({ props, reads }) => {
        const { formula = "=0", queries = {} } = explorationOf(formulaSpec, props).settings;

        return writeTo(reads.book, { formula, queries });
      },
    },
  },
}).make({
  init: () => ({ typed: null, queryName: "" }),
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(formulaSpec, $.props), change)),
    UpdatedFormula: ($, { text }) =>
      $.evolve({ typed: text }).run(
        explore($.props.route, explorationOf(formulaSpec, $.props), { formula: text }),
      ),
    LeftFormula: ($) => $.evolve({ typed: null }),
    UpdatedQueryName: ($, { text }) => $.evolve({ queryName: text }),
    SubmittedQuery: ($) => {
      const queries = withNewQuery(queriesOf($.props), $.model.queryName);

      return queries === null
        ? $.model
        : $.evolve({ queryName: "" }).run(
            explore($.props.route, explorationOf(formulaSpec, $.props), { queries }),
          );
    },
  },
  view: (h, { queryName, typed }) => {
    const exploration = explorationOf(formulaSpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const { formula = "", queries = {} } = settings;

    return ReportShell(h, {
      props: {
        ...shellProps(h.props, exploration, {
          version: 1,
          type: "formula",
          settings: unnamed,
          scope: { accounts: scope },
        }),
        bare: true,
      },
      onEmit: { Renamed: ({ name }) => FormulaMessage.Changed({ change: { name } }) },
      slots: {
        body: [
          h.div
            .key("result")
            .class("grid min-h-40 place-items-center rounded-xl border bg-card p-6")
            .children(
              QueryBody(h, h.queries.result, ({ error, result }) =>
                error === null || error === ""
                  ? h.span
                      .class("font-semibold")
                      .style({ fontSize: "28px" })
                      .children(formulaText(result))
                  : h.span.class("text-sm text-destructive-foreground").children(error),
              ),
            ),
          h.section
            .key("formula")
            .class("grid gap-2")
            .on("focusout", FormulaMessage.LeftFormula())
            .children(
              h.h2.class("text-sm font-medium").children("Formula"),
              TextArea(h, {
                label: "Formula",
                class: "min-h-24 font-mono text-xs",
                value: typed ?? formula,
                onUpdate: (text) => FormulaMessage.UpdatedFormula({ text }),
              }),
              h.p
                .class("text-xs text-muted-foreground")
                .children(`Spreadsheet functions, plus ${FORMULA_FUNCTIONS.join(", ")}.`),
            ),
          h.section
            .key("queries")
            .class("grid gap-3")
            .children(
              h.h2.class("text-sm font-medium").children("Queries"),
              Object.entries(queries).map(([name, query]) => queryCard(h, queries, name, query)),
              h.form
                .class("flex items-center gap-2")
                .on("submit", FormulaMessage.SubmittedQuery())
                .children(
                  TextInput(h, {
                    label: "Query name",
                    placeholder: "Query name",
                    class: "w-48",
                    value: queryName,
                    onUpdate: (text) => FormulaMessage.UpdatedQueryName({ text }),
                  }),
                  Button(h, { variant: "outline", type: "submit" }).children(
                    Icon(h, Plus),
                    "Add query",
                  ),
                ),
            ),
        ],
      },
    });
  },
});

export const FormulaPage = reportPage({
  name: "FormulaPage",
  title: formulaSpec.title,
  type: "formula",
  report: (h, placed) => FormulaReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, EvaluateFormula.layer)));
