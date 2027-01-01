import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { Pane } from "#pane/components/Pane";
import { PaneDock } from "#pane/components/PaneDock";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { book, payee, payeeActivity, payeeOverview } from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { PayeesPage } from "./components/PayeesPage.ts";

const refusing = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(refusing));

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
    Docked.pipe(
      Component.provide(Layer.mergeAll(app, answers)),
      Component.provide([
        { provider: OpenBook, props: () => ({ book }) },
        { provider: Connection, props: () => ({ book: book.id }) },
        { provider: Screen, props: () => ({ initialPhone: false }) },
        Pane,
      ]),
    ),
    {},
  );
  return { play, sent: Ref.get(sent) };
});

const services = Layer.mergeAll(
  app,
  Router.memory({ routes: AppRoute, url: AppRoute.Payees.href() }),
).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

layer(services, { buildPerTest: true })("the Payees page as a person uses it", (it) => {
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
