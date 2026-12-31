import { describe, it } from "@effect/vitest";
import { StorageError } from "@reeve/contract";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlMount } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { book } from "#testing/fixtures";
import { SankeyBody } from "./SankeyBody.ts";

const measured = HtmlScene.make(SankeyBody, { settings: {}, target: null }).pipe(
  Effect.map((scene) =>
    scene.shared(OpenBook, book).mounted(HtmlMount.Size, { width: 600, height: 300 }),
  ),
);

const loading = HtmlLocator.role("status", { name: "Loading" });

const retry = HtmlLocator.role("button", { name: "Retry" });

const failed = Locator.text("This widget could not be loaded.");

describe("SankeyBody", () => {
  it.effect("says it is loading, then why it failed, and tries again when asked", () =>
    Effect.gen(function* retries() {
      const scene = yield* measured;
      scene
        .expect(loading)
        .toExist()
        .loadFailed("report", new StorageError({ message: "The disk is gone", cause: null }))
        .expect(failed)
        .toExist()
        .expect(Locator.text("The disk is gone"))
        .toExist()
        .expect(loading)
        .toBeAbsent()
        .click(retry)
        .expectExact(RefreshBook)
        .resolve(RefreshBook, Component.noop);
    }),
  );

  it.effect("shows its range after a failure, with no failure words left", () =>
    Effect.gen(function* recovers() {
      const scene = yield* measured;
      scene
        .loadFailed("report", new StorageError({ message: "The disk is gone", cause: null }))
        .loaded("report", {
          start: "2026-01",
          end: "2026-03",
          view: "spent",
          layerFrom: "account",
          layerTo: "category",
          nodes: [],
          links: [],
        })
        .expect(Locator.text(/\(Spent\)/u))
        .toExist()
        .expect(failed)
        .toBeAbsent()
        .expect(retry)
        .toBeAbsent();
    }),
  );
});
