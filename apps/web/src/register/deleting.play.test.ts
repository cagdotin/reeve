import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Predicate, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { BankSync } from "#accounts/components/BankSync";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { RegisterPage } from "#register/components/RegisterPage";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { account, book, posting, registerRow, transaction } from "#testing/fixtures";
import { Theme } from "#theme/components/Theme";
import { appLayer } from "../app-layer.ts";

const themed = { initial: "system", initialSystemDark: false } as const;

const shared = Component.provide([
  { provider: OpenBook, props: () => ({ book }) },
  { provider: Connection, props: () => ({ book: book.id }) },
  { provider: Screen, props: () => ({ initialPhone: false }) },
  { provider: Theme, props: () => themed },
  BankSync,
  Pane,
]);

const Sent = Schema.Struct({
  ids: Schema.Array(Schema.String),
  confirmReconciled: Schema.optionalKey(Schema.Boolean),
});

const json = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const decodeSent = Schema.decodeSync(Schema.fromJsonString(Sent));

const reconciled = transaction("a", {
  payee: "Corner Grocer",
  postings: [posting("checking", { reconciled: true })],
});

const found = json(reconciled);

const unlinked = json({
  configured: true,
  applicationId: null,
  redirectUrl: null,
  connections: [],
  links: [],
});

const server = (sent: Ref.Ref<readonly (typeof Sent.Type)[]>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const respond = (body: string) =>
        HttpClientResponse.fromWeb(
          request,
          new Response(body, { headers: { "content-type": "application/json" } }),
        );
      if (url.pathname.endsWith("/transactions/a")) {
        return Effect.succeed(respond(found));
      }
      if (url.pathname.endsWith("/bank")) {
        return Effect.succeed(respond(unlinked));
      }
      if (
        url.pathname.endsWith("/transactions/delete") &&
        Predicate.isTagged(request.body, "Uint8Array")
      ) {
        const payload = decodeSent(new TextDecoder().decode(request.body.body));
        return Ref.update(sent, (all) => [...all, payload]).pipe(
          Effect.as(respond(json({ deleted: payload.ids }))),
        );
      }
      return Effect.succeed(
        HttpClientResponse.fromWeb(request, new Response(null, { status: 502 })),
      );
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://reeve.test"))),
  );

const appOver = (http: Layer.Layer<HttpClient.HttpClient>) =>
  appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(http));

const register = (sent: Ref.Ref<readonly (typeof Sent.Type)[]>) => {
  const app = appOver(server(sent));
  return HtmlPlay.make(
    RegisterPage.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          operations.ListAccounts.toLayer(() =>
            Effect.succeed([account("checking", { name: "Checking" })]),
          ),
          operations.ListTransactions.toLayer(() =>
            Effect.succeed({
              rows: [registerRow("a", { payee: "Corner Grocer", reconciled: true })],
              total: 1,
            }),
          ),
          operations.ListCategories.toLayer(() => Effect.succeed([])),
          operations.ListPayees.toLayer(() => Effect.succeed([])),
        ),
      ),
      shared,
      Component.provide(app),
    ),
    { route: AppRoute.Register({ params: { account: "checking" } }) },
  );
};

const host = Layer.mergeAll(
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: "/accounts/checking" }),
).pipe(Layer.provideMerge(TestHost.layer()));

const select = HtmlLocator.role("checkbox", { name: "Select" });

const remove = HtmlLocator.role("button", { name: "Delete" });

const prompt = HtmlLocator.role("alertdialog", { name: "Delete a reconciled transaction?" });

const cancel = HtmlLocator.role("button", { name: "Cancel" });

const anyway = HtmlLocator.role("button", { name: "Delete anyway" });

layer(host, { buildPerTest: true })("deleting from the register", (it) => {
  it.effect("a reconciled row selected and deleted asks first, and Cancel keeps it", () =>
    Effect.gen(function* asks() {
      const sent = yield* Ref.make<readonly (typeof Sent.Type)[]>([]);
      const play = yield* register(sent);
      yield* play.click(select);
      yield* play.click(remove);
      yield* play.expect(prompt).toExist();
      yield* play.click(cancel);
      yield* play.expect(prompt).toBeAbsent();
      assert.deepStrictEqual(yield* Ref.get(sent), []);
      yield* play.click(remove);
      yield* play.expect(prompt).toExist();
      yield* play.click(anyway);
      assert.deepStrictEqual(yield* Ref.get(sent), [{ ids: ["a"], confirmReconciled: true }]);
      yield* play.expect(prompt).toBeAbsent();
    }),
  );
});
