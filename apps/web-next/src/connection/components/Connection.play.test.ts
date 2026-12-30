import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { refusingServer, Requests } from "#testing/refusing-server";
import { RefreshBook } from "../services/RefreshBook.ts";
import { Connection } from "./Connection.ts";

const Status = Html.component({
  name: "Status",
  model: Schema.Null,
  message: Schema.Never,
  reads: { connection: Connection },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.p(h.reads.connection.status),
  })
  .pipe(
    Component.provide([{ provider: Connection, props: () => ({ book: "b1" }) }, RefreshBook.layer]),
  );

layer(refusingServer.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "a server that refuses the change feed",
  (it) => {
    it.effect("is asked again after 1, then 2 seconds", () =>
      Effect.gen(function* retries() {
        const requests = yield* Requests;
        const play = yield* HtmlPlay.make(Status, {});

        yield* play.expect(Locator.text("reconnecting")).toExist();
        assert.strictEqual(yield* Ref.get(requests), 1);

        yield* TestClock.adjust("1 second");
        yield* play.expect(Locator.text("reconnecting")).toExist();
        assert.strictEqual(yield* Ref.get(requests), 2);

        yield* TestClock.adjust("1 second");
        assert.strictEqual(yield* Ref.get(requests), 2);

        yield* TestClock.adjust("1 second");
        yield* play.expect(Locator.text("reconnecting")).toExist();
        assert.strictEqual(yield* Ref.get(requests), 3);
      }),
    );
  },
);
