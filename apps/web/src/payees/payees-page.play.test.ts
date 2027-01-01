import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import * as operations from "#api/operations";
import { PaneDock } from "#pane/components/PaneDock";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { payee, payeeActivity, payeeOverview } from "#testing/fixtures";
import { app, hostAt, shellProviders } from "#testing/page-setup";
import { PayeesPage } from "./components/PayeesPage.ts";

const onComputer = Component.provide([
  { provider: Screen, props: () => ({ initialPhone: false }) },
  ...shellProviders,
]);

const Docked = Html.component({
  name: "Docked",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      PaneDock(h, {
        props: { initialHostWidth: 1200, initialWidth: null },
        slots: { page: PayeesPage(h, { props: { route: AppRoute.Payees() } }) },
      }),
    ),
});

const written = Effect.fnUntraced(function* written() {
  const sent = yield* Ref.make<readonly string[]>([]);
  const record = (name: string) => Ref.update(sent, (all) => [...all, name]);
  const answers = Layer.mergeAll(
    operations.PayeeActivity.toLayer(() =>
      Effect.succeed(payeeOverview([payeeActivity("Grocer"), payeeActivity("Bakery")])),
    ),
    operations.ListPayees.toLayer(() => Effect.succeed([payee("Grocer"), payee("Bakery")])),
    operations.ListAccounts.toLayer(() => Effect.succeed([])),
    operations.ListCategories.toLayer(() => Effect.succeed([])),
    operations.ListRules.toLayer(() => Effect.succeed([])),
    operations.TryUpdatePayee.toLayer(() =>
      record("update").pipe(Effect.as(payee("Grocer", { name: "Bakery" }))),
    ),
    operations.TryMergePayees.toLayer(() => record("merge").pipe(Effect.as(payee("Bakery")))),
  );
  const play = yield* HtmlPlay.make(
    Docked.pipe(Component.provide(Layer.mergeAll(app, answers)), onComputer),
    {},
  );
  return { play, sent: Ref.get(sent) };
});

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

layer(hostAt("/payees"), { buildPerTest: true })("the Payees page as a person uses it", (it) => {
  it.effect("Save and continue never merges a renamed payee into another, and says why", () =>
    Effect.gen(function* refuses() {
      const { play, sent } = yield* written();
      const title = HtmlLocator.role("heading", { name: "Edit Grocer" });
      yield* play.click(button("Grocer"));
      yield* play.type(HtmlLocator.role("textbox", { name: "Name" }), "Bakery");
      yield* play.click(button("Close panel"));
      yield* play.click(button("Save and continue"));
      assert.deepStrictEqual(yield* sent, [], "neither payee is merged or renamed");
      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Merging into Bakery takes its own button in the form.");
      yield* play.expect(title).toExist();
      yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveValue("Bakery");
      yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();
    }),
  );
});
