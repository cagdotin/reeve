import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlMount } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { FEATURES } from "#demos/features";
import { Tile } from "#demos/Tile";
import { TILES } from "#demos/tiles";
import { STILL } from "#motion/reveal";

const article = HtmlLocator.role("article");

const LAST_VERSION = "You · Today";

const FIRST_VERSION = "App · Oct 2";

const historyTile = HtmlScene.make(Tile, { name: "history" }).pipe(
  Effect.map((scene) => scene.mounted(HtmlMount.OnScreen, true)),
);

describe("a feature's tile", () => {
  it.effect("plays under a mouse and rests without one", () =>
    Effect.gen(function* plays() {
      const scene = yield* historyTile;

      scene
        .expect(article)
        .toHaveText(new RegExp(LAST_VERSION, "u"))
        .fire(article, "pointerenter", { pointerType: "mouse" })
        .expect(article)
        .toHaveText(new RegExp(FIRST_VERSION, "u"))
        .fire(article, "pointerleave")
        .expect(article)
        .toHaveText(new RegExp(LAST_VERSION, "u"));
    }),
  );

  it.effect("plays on its own on a touch screen, but never for reduced motion", () =>
    Effect.gen(function* touch() {
      const scene = yield* historyTile;

      scene
        .mediaQuery("(hover: none)", true)
        .expect(article)
        .toHaveText(new RegExp(FIRST_VERSION, "u"))
        .mediaQuery(STILL, true)
        .expect(article)
        .toHaveText(new RegExp(LAST_VERSION, "u"));
    }),
  );

  it.each(TILES)("%s starts and rests on frames it has", (name) => {
    const { script } = FEATURES[name];

    for (const step of script.waits.keys()) {
      assert.isDefined(script.waits[script.start(step)]);
      assert.isDefined(script.waits[script.stop(step)]);
      assert.strictEqual(script.stop(script.stop(step)), script.stop(step));
    }
  });
});
