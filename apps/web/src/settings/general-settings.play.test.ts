import { assert, layer } from "@effect/vitest";
import { BookSettings } from "@reeve/contract";
import { Effect, Layer, Ref, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Preferences } from "#preferences/services/Preferences";
import { book } from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { SettingsChangeSchema } from "./changes.ts";
import type { SettingsChange } from "./changes.ts";
import { GeneralSettings } from "./components/GeneralSettings.ts";

const refusing = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(refusing));

const settings = (sent: Ref.Ref<readonly SettingsChange[]>) =>
  HtmlPlay.make(
    GeneralSettings.pipe(
      Component.provide(
        Layer.merge(
          app,
          operations.UpdateBook.toLayer(({ payload }) =>
            Ref.update(sent, (all) => [
              ...all,
              Schema.decodeSync(SettingsChangeSchema)(payload),
            ]).pipe(Effect.as(Schema.decodeSync(BookSettings)({ ...book.settings, ...payload }))),
          ),
        ),
      ),
      Component.provide([{ provider: OpenBook, props: () => ({ book }) }]),
    ),
    {},
  );

const host = app.pipe(Layer.provideMerge(TestHost.layer()));

layer(host, { buildPerTest: true })("a book's settings as a person changes them", (it) => {
  it.effect("sends the number format that is picked", () =>
    Effect.gen(function* picks() {
      const sent = yield* Ref.make<readonly SettingsChange[]>([]);
      const play = yield* settings(sent);
      yield* play.click(HtmlLocator.role("combobox", { name: "Number format" }));
      yield* play.click(HtmlLocator.role("option", { name: "1.234.567,89" }));
      assert.deepStrictEqual(yield* Ref.get(sent), [{ numberFormat: "dot-comma" }]);
    }),
  );
});
