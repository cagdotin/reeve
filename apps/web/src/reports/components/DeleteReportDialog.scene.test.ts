import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ReturnFocus } from "@reeve/ui/return-focus";
import { DeleteSavedReport } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { DeleteReportDialog, DeleteReportEvents } from "./DeleteReportDialog.ts";

const remove = HtmlLocator.role("button", { name: "Delete" });

const dialog = HtmlScene.make(DeleteReportDialog, {
  open: true,
  report: { id: "r", name: "Shared spending" },
}).pipe(Effect.map((scene) => scene.shared(OpenBook, book)));

describe("DeleteReportDialog", () => {
  it.effect("says that widgets stay, deletes the report, and opens the library", () =>
    Effect.gen(function* deletes() {
      const scene = yield* dialog;
      scene
        .expectMount(ReturnFocus({ open: true }))
        .expect(Locator.text("Widgets made from it stay on your dashboards as they are."))
        .toExist()
        .click(remove)
        .expectExact(DeleteSavedReport.make({ params: { book: "b1", id: "r" } }))
        .resolve(DeleteSavedReport, { deleted: "r" })
        .emitted(DeleteReportEvents.Closed())
        .resolve(Router.Push, "navigated");
    }),
  );
});
