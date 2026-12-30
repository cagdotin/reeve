import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { PaintTheme, ThemeSwitch } from "#islands/ThemeSwitch";

const radio = (name: string) => HtmlLocator.role("radio", { name });

describe("ThemeSwitch", () => {
  it.effect("paints the theme that was picked", () =>
    Effect.gen(function* picks() {
      const scene = yield* HtmlScene.make(ThemeSwitch, {});

      scene
        .expect(radio("System"))
        .toBeChecked()
        .change(radio("Dark"), { checked: true })
        .expectExact(PaintTheme.make({ theme: "dark" }))
        .resolve(PaintTheme, Component.noop)
        .expect(radio("Dark"))
        .toBeChecked();
    }),
  );
});
