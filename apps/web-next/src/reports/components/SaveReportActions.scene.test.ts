import type { SavedReport } from "@reeve/contract/catalog";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component, Router } from "effect/ui";
import { Locator } from "effect/ui/testing";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { ReturnFocus } from "@reeve/ui-next/return-focus";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { UpdateSavedReport } from "../services/UpdateSavedReport.ts";
import { SaveReportActions } from "./SaveReportActions.ts";

const definition = {
  version: 1,
  type: "summary",
  settings: { content: { type: "avgPerMonth" } },
  scope: { accounts: { mode: "all" } },
} as const;

const saved: SavedReport = { id: "r1", name: "Rent", createdAt: 0, definition };

const route = AppRoute.ReportSummary({ search: { report: "r1", explore: { name: "Rent" } } });

const button = (name: string) => HtmlLocator.role("button", { name });

const actions = (fields: { readonly saved: SavedReport | null }) =>
  HtmlScene.make(SaveReportActions, {
    route,
    name: "Rent",
    missing: false,
    dirty: true,
    definition,
    ...fields,
  }).pipe(Effect.map((scene) => scene.shared(OpenBook, book)));

const usage = (count: number) => ({
  reportId: "r1",
  placements: Array.from({ length: count }, (_, index) => ({
    id: `w${index}`,
    pageId: "p",
    host: null,
    pageName: "Today",
    title: `Widget ${index}`,
  })),
});

const settled = Router.patchSearch(AppRoute, route, { explore: undefined });

describe("saving a report", () => {
  it.effect("saves at once when no widget shows it, then cleans the address", () =>
    Effect.gen(function* savesAtOnce() {
      const scene = yield* actions({ saved });

      scene
        .loaded("usage", usage(0))
        .expectMount(ReturnFocus({ open: false }))
        .click(button("Save report"))
        .expectExact(
          UpdateSavedReport.make({
            params: { book: "b1", id: "r1" },
            payload: { name: "Rent", settings: definition.settings },
          }),
        )
        .resolve(UpdateSavedReport, saved)
        .expectExact(settled)
        .resolve(Router.PatchSearch, "navigated");
    }),
  );

  it.effect("asks first when widgets show it, naming them", () =>
    Effect.gen(function* asksFirst() {
      const scene = yield* actions({ saved });
      const dialog = HtmlLocator.role("alertdialog", { name: "Save “Rent”?" });

      scene
        .loaded("usage", usage(2))
        .expectMount(ReturnFocus({ open: false }))
        .click(button("Save report"))
        .expect(dialog)
        .toExist()
        .expect(dialog)
        .toHaveText(/The 2 widgets that show/u)
        .click(button("Save report").pipe(Locator.inside(dialog)))
        .expectExact(UpdateSavedReport)
        .fail(
          UpdateSavedReport,
          new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
        )
        .expectHas(Notify)
        .resolve(Notify, Component.noop);
    }),
  );
});
