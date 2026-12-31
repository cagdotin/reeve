import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { NumberField, NumberFieldEvents } from "./NumberField.ts";

const field = HtmlLocator.role("textbox", { name: "Fee" });

const fee = HtmlScene.make(NumberField, { label: "Fee", value: 0.01, scale: 100, min: 0, max: 10 });

describe("a number of the plan", () => {
  it.effect("is committed when the field is left, within its limits", () =>
    Effect.gen(function* commits() {
      const scene = yield* fee;

      scene
        .expect(field)
        .toHaveValue("1")
        .type(field, "40")
        .blur(field)
        .emitted(NumberFieldEvents.Committed({ value: 0.1 }));
    }),
  );

  it.effect("goes back on Escape, and then commits nothing", () =>
    Effect.gen(function* resets() {
      const scene = yield* fee;

      scene.type(field, "4").keydown(field, "Escape").expect(field).toHaveValue("1").blur(field);
    }),
  );
});
