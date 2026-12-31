import { currentMonth } from "@reeve/contract/rules";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { InspectDeletion } from "#register/services/InspectDeletion";
import { AppRoute } from "#routes";
import { CheckTemplates } from "#targets/services/CheckTemplates";
import { SavedView } from "../queries/SavedView.ts";
import { BudgetMonths } from "./BudgetMonths.ts";

export const BudgetPageNoDeps = Html.component({
  name: "BudgetPage",
  props: Schema.Struct({ route: AppRoute.subset(["Budget"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { saved: { query: SavedView, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.class("contents").children(
      Option.match(AsyncResult.value(h.queries.saved), {
        onNone: () => null,
        onSome: (saved) =>
          BudgetMonths(h, {
            props: { saved, month: h.props.route.search.month ?? currentMonth() },
          }),
      }),
    ),
});

const budgetLayer = Layer.mergeAll(CheckTemplates.layer, InspectDeletion.layer, SavedView.layer);

export const BudgetPage = BudgetPageNoDeps.pipe(Component.provide(budgetLayer));
