import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ReturnFocus } from "@reeve/ui-next/return-focus";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { DeleteCustomReport } from "../services/DeleteCustomReport.ts";
import { DeleteReportDialog, DeleteReportEvents } from "./DeleteReportDialog.ts";

const usage = {
  reportId: "r",
  placements: [
    { id: "w", pageId: "p", host: null, pageName: "My dashboard", title: "Spending card" },
  ],
};

const remove = HtmlLocator.role("button", { name: "Delete" });

const dialog = HtmlScene.make(DeleteReportDialog, {
  open: true,
  report: { id: "r", name: "Shared spending" },
}).pipe(Effect.map((scene) => scene.shared(OpenBook, book)));

describe("DeleteReportDialog", () => {
  it.effect("names the widgets that go too, deletes just those, and opens the library", () =>
    Effect.gen(function* deletes() {
      const scene = yield* dialog;

      scene.expect(remove).toBeDisabled();
      scene
        .loaded("usage", usage)
        .expectMount(ReturnFocus({ open: true }))
        .expect(Locator.text("My dashboard: Spending card"))
        .toExist()
        .click(remove)
        .expectExact(
          DeleteCustomReport.make({
            params: { book: "b1", id: "r" },
            payload: { expectedPlacementIds: ["w"] },
          }),
        )
        .resolve(DeleteCustomReport, { deleted: "r" })
        .emitted(DeleteReportEvents.Closed())
        .resolve(Router.Push, "navigated");
    }),
  );
});
