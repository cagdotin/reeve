import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { REPORT_LIBRARY } from "#reports/library";
import { AppRoute } from "#routes";
import { TellPage } from "#host/services/TellHost";
import { FillSlot } from "#shell/services/FrameSlots";
import { book } from "#testing/fixtures";
import { ReportsPage } from "./ReportsPage.ts";

const definition = {
  version: 1,
  type: "net-worth",
  settings: {},
  scope: { accounts: { mode: "all" } },
} as const;

const kept = { id: "r1", name: "Family net worth", createdAt: 0, definition };

const savedSection = HtmlLocator.role("region", { name: "Saved reports" });

const shown = Effect.fnUntraced(function* shown(saved: readonly (typeof kept)[]) {
  const scene = yield* HtmlScene.make(ReportsPage, { route: AppRoute.Reports() });
  return scene
    .shared(OpenBook, book)
    .loaded("saved", saved)
    .expectMount(FillSlot({ slot: "title" }))
    .expectMount(FillSlot({ slot: "actions" }))
    .expectMount(TellPage({ title: "All reports", search: null, selected: [] }));
});

describe("All reports", () => {
  it.effect("lists the saved reports first, each opening on itself", () =>
    Effect.gen(function* lists() {
      const scene = yield* shown([kept]);
      scene
        .expect(HtmlLocator.role("main"))
        .toHaveText(/^Saved reports/u)
        .expect(
          Locator.inside(savedSection, HtmlLocator.role("link", { name: /^Family net worth/u })),
        )
        .toHaveAttribute("href", "/reports/net-worth?report=r1");
    }),
  );

  it.effect("is headed All reports and links every report in the library to its address", () =>
    Effect.gen(function* links() {
      const scene = yield* shown([]);
      scene.expect(HtmlLocator.role("heading", { level: 1, name: "All reports" })).toExist();
      for (const { label, to } of REPORT_LIBRARY.flatMap(({ reports }) => reports)) {
        scene
          .expect(HtmlLocator.role("link", { name: new RegExp(`^${label}`, "u") }))
          .toHaveAttribute("href", to);
      }
    }),
  );

  it.effect("has no saved section while nothing is saved", () =>
    Effect.gen(function* none() {
      const scene = yield* shown([]);
      scene.expect(savedSection).toBeAbsent();
    }),
  );
});
