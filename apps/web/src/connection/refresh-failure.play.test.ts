import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { RulesPage } from "#rules/components/RulesPage";
import { book, ruleActivity, ruleOverview } from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { Connection } from "./components/Connection.ts";
import { ConnectionAlert } from "./components/ConnectionAlert.ts";

const rule = (id: string, position: number) =>
  ruleActivity(id, { position, actions: [{ op: "set", field: "notes", value: `${id} rule` }] });

const overview = ruleOverview([rule("kept", 1), rule("doomed", 2)]);

const json = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const activity = json(overview);

const removed = json({ deleted: ["doomed"] });

const server = (asked: Ref.Ref<number>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const respond = (body: string) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(body, { headers: { "content-type": "application/json" } }),
          ),
        );
      const unreachable = Effect.fail(
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request }),
        }),
      );
      if (url.pathname.endsWith("/rules/delete")) {
        return respond(removed);
      }
      if (url.pathname.endsWith("/rules/activity")) {
        return Ref.getAndUpdate(asked, (count) => count + 1).pipe(
          Effect.flatMap((before) => (before === 0 ? respond(activity) : unreachable)),
        );
      }
      return unreachable;
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://reeve.test"))),
  );

const Harness = Html.component({ name: "Shown", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(ConnectionAlert(h, {}), RulesPage(h, { props: { route: AppRoute.Rules() } })),
});

const shown = (asked: Ref.Ref<number>) => {
  const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(server(asked)));
  return HtmlPlay.make(
    Harness.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          operations.ListSchedules.toLayer(() => Effect.succeed([])),
          operations.ListAccounts.toLayer(() => Effect.succeed([])),
          operations.ListCategories.toLayer(() => Effect.succeed([])),
          operations.ListPayees.toLayer(() => Effect.succeed([])),
        ),
      ),
      Component.provide([
        { provider: OpenBook, props: () => ({ book }) },
        { provider: Connection, props: () => ({ book: book.id }) },
        Pane,
      ]),
      Component.provide(app),
    ),
    {},
  );
};

const host = Layer.mergeAll(
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: AppRoute.Rules.href() }),
).pipe(Layer.provideMerge(TestHost.layer()));

const reconnecting = Locator.text("Reconnecting…");

layer(host, { buildPerTest: true })("a refresh while the connection is down", (it) => {
  it.effect("keeps the rows and leaves the connection's strip as the only word on it", () =>
    Effect.gen(function* refreshes() {
      const asked = yield* Ref.make(0);
      const play = yield* shown(asked);
      const main = HtmlLocator.role("main");
      yield* play.expect(main).toHaveText(/kept rule/u);
      yield* play.expect(reconnecting).toExist();
      yield* play.click(HtmlLocator.role("button", { name: "Rule 2 options" }));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Delete…" }));
      yield* play.click(HtmlLocator.role("button", { name: "Delete" }));
      assert.isAtLeast(yield* Ref.get(asked), 2, "the page asked for its rules again");
      yield* play.expect(main).toHaveText(/kept rule/u);
      yield* play.expect(reconnecting).toExist();
      yield* play.expect(Locator.text("This could not be refreshed")).toBeAbsent();
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent();
    }),
  );
});
