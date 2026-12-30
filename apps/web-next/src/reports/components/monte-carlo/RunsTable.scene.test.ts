import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { RunsTable, RunsTableEvents } from "./RunsTable.ts";

const runs = {
  rankedRuns: [1, 0],
  endingBalances: [1_234_567.4, 0],
  depletionYearBySimulation: [-1, 5],
  totalWithdrawnBySimulation: [6_000_000, 890_000],
};

describe("the list of runs", () => {
  it.effect("shows what each run left and paid out, and opens the one clicked", () =>
    Effect.gen(function* lists() {
      const scene = yield* HtmlScene.make(RunsTable, { runs, startAge: 60 });

      scene
        .shared(OpenBook, book)
        .expect(Locator.text("Ran out at age 64"))
        .toExist()
        .expect(Locator.text("8,900.00"))
        .toExist()
        .expect(Locator.text("12,345.67"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Open run ranked 2" }))
        .emitted(RunsTableEvents.Opened({ run: 0 }));
    }),
  );
});
