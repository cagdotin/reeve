import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { Theme } from "#theme/components/Theme";
import { SectionHead } from "./SectionHead.ts";

const household = { ...book, settings: { ...book.settings, name: "Household" } };

const head = (section: "general" | "books", title: string) =>
  HtmlScene.make(SectionHead, { section, title }).pipe(
    Effect.map((scene) =>
      scene
        .shared(OpenBook, household)
        .shared(Theme, {
          choice: "system",
          shown: "light",
          revision: 0,
          shell: "full",
          pageColor: "#ffffff",
        })
        .loaded("books", [{ id: "b2", name: "Kept", file: "/tmp/b2.sqlite" }])
        .loaded("banks", {
          configured: true,
          applicationId: null,
          redirectUrl: null,
          connections: [],
          links: [],
        }),
    ),
  );

describe("the head of a settings section", () => {
  it.effect("names the open book and its budget type", () =>
    Effect.gen(function* general() {
      const scene = yield* head("general", "General");
      scene.expect(Locator.text("Household, envelope budget")).toExist();
    }),
  );

  it.effect("counts the books on this computer", () =>
    Effect.gen(function* books() {
      const scene = yield* head("books", "Books");
      scene.expect(Locator.text("1 book on this computer")).toExist();
    }),
  );
});
