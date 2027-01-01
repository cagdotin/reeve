import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { TellPage } from "#host/services/TellHost";
import { FillSlot } from "#shell/services/FrameSlots";
import { book } from "#testing/fixtures";
import { ItemSpendingPage } from "./ItemSpendingPage.ts";

const page = HtmlScene.make(ItemSpendingPage, { route: AppRoute.ReportItems() }).pipe(
  Effect.map((scene) =>
    scene
      .shared(OpenBook, book)
      .expectMount(FillSlot({ slot: "title" }))
      .expectMount(FillSlot({ slot: "context" }))
      .expectMount(TellPage({ title: "Item spending", search: null, selected: [] })),
  ),
);

const cells = (name: string) => HtmlLocator.role("cell", { name });

describe("ItemSpendingPage", () => {
  it.effect("shows what was spent, and each group's part of it", () =>
    Effect.gen(function* figures() {
      const scene = yield* page;
      scene
        .loaded("report", {
          groups: [
            { id: "c1", name: "Dairy", amount: 2500, lines: 4 },
            { id: null, name: "No item category", amount: 7500, lines: 9 },
          ],
          total: 10_000,
        })
        .expect(Locator.text("100.00"))
        .toExist()
        .expect(cells("75.00"))
        .toExist()
        .expect(cells("25.0%"))
        .toExist()
        .expect(HtmlLocator.role("columnheader", { name: "Item category" }))
        .toExist();
    }),
  );

  it.effect("leads to Receipts when the range has no lines", () =>
    Effect.gen(function* empty() {
      const scene = yield* page;
      scene
        .loaded("report", { groups: [], total: 0 })
        .expect(HtmlLocator.role("link", { name: "Add receipts" }))
        .toExist();
    }),
  );
});
