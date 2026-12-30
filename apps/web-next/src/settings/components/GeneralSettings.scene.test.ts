import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { OpenBook } from "#books/components/OpenBook";
import { UpdateBook } from "#books/services/UpdateBook";
import { book } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { GeneralSettings } from "./GeneralSettings.ts";

const settings = HtmlScene.make(GeneralSettings, {}).pipe(
  Effect.map((scene) => scene.shared(OpenBook, book)),
);

const name = HtmlLocator.role("textbox", { name: "Name" });

const depth = HtmlLocator.role("spinbutton", { name: "Category nesting depth" });

const lost = new HttpApiClientError.HttpApiClientError({ kind: "TransportError" });

describe("a book's settings", () => {
  it.effect("saves a name when the field is left, and then shows the book's own", () =>
    Effect.gen(function* renames() {
      const scene = yield* settings;

      scene
        .type(name, "Household")
        .expectNone()
        .blur(name)
        .expectExact(UpdateBook.make({ params: { book: "b1" }, payload: { name: "Household" } }))
        .resolve(UpdateBook, { ...book.settings, name: "Household" })
        .shared(OpenBook, { ...book, settings: { ...book.settings, name: "Home" } })
        .expect(name)
        .toHaveValue("Home");
    }),
  );

  it.effect("puts back a depth that is no depth, or that the book refuses", () =>
    Effect.gen(function* resets() {
      const scene = yield* settings;

      scene
        .type(depth, "0")
        .blur(depth)
        .expectNone()
        .expect(depth)
        .toHaveValue("2")
        .type(depth, "1")
        .blur(depth)
        .fail(UpdateBook, lost)
        .resolve(Notify, Component.noop)
        .expect(depth)
        .toHaveValue("2");
    }),
  );
});
