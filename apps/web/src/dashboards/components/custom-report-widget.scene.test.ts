import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { OpenBook } from "#books/components/OpenBook";
import { newCustomReport } from "#reports/custom-options";
import { book, widget } from "#testing/fixtures";
import { WidgetCard } from "./WidgetCard.ts";

const card = widget("custom-report", {
  id: "w",
  definition: {
    version: 1,
    type: "custom",
    settings: newCustomReport(),
    scope: { accounts: { mode: "all" } },
  },
  config: {
    version: 1,
    title: "Spending card",
    presentation: {},
    scope: { accounts: { mode: "inherit" } },
  },
});

describe("a widget made from a custom report", () => {
  it.effect("opens its own report from its title", () =>
    Effect.gen(function* opens() {
      const scene = yield* HtmlScene.make(WidgetCard, {
        widget: card,
        dashboards: [],
        arrange: null,
      });
      scene
        .shared(OpenBook, book)
        .loaded("accounts", [])
        .expect(HtmlLocator.role("link", { name: "Spending card" }))
        .toHaveAttribute("href", "/reports/custom?widget=w");
    }),
  );
});
