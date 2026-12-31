import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { UpdateSavedReport, UpdateWidget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book, widget } from "#testing/fixtures";
import { isWidget, ReportSource } from "../source.ts";
import type { ReportSourceValue } from "../source.ts";
import { SaveReportActions } from "./SaveReportActions.ts";

const definition = {
  version: 1,
  type: "summary",
  settings: { content: { type: "avgPerMonth" } },
  scope: { accounts: { mode: "all" } },
} as const;

const saved = ReportSource.Report({ id: "r1", name: "Rent", definition });

const config = {
  version: 1,
  title: null,
  presentation: { fontSize: 32 },
  scope: { accounts: { mode: "inherit" } },
} as const;

const placed = ReportSource.Widget({
  id: "w",
  name: "Summary",
  definition,
  config,
  dashboard: { id: "p", name: "Today" },
});

const reportRoute = AppRoute.ReportSummary({
  search: { report: "r1", explore: { name: "Rent" } },
});

const widgetRoute = AppRoute.ReportSummary({
  search: { widget: "w", explore: { name: "Rent" } },
});

const kept = { id: "r1", name: "Rent", createdAt: 0, definition };

const button = (name: string) => HtmlLocator.role("button", { name });

const actions = (source: ReportSourceValue, name = "Rent") =>
  HtmlScene.make(SaveReportActions, {
    route: isWidget(source) ? widgetRoute : reportRoute,
    name,
    saved: source,
    missing: false,
    dirty: true,
    definition,
  }).pipe(Effect.map((scene) => scene.shared(OpenBook, book)));

const { settings } = definition;

describe("saving a report", () => {
  it.effect("writes the saved report at once, then cleans the address", () =>
    Effect.gen(function* savesAReport() {
      const scene = yield* actions(saved);
      scene
        .click(button("Save report"))
        .expectExact(
          UpdateSavedReport.make({
            params: { book: "b1", id: "r1" },
            payload: { name: "Rent", settings },
          }),
        )
        .resolve(UpdateSavedReport, kept)
        .expectExact(Router.patchSearch(AppRoute, reportRoute, { explore: undefined }))
        .resolve(Router.PatchSearch, "navigated");
    }),
  );

  it.effect("writes only the widget it was opened from, with its new name as title", () =>
    Effect.gen(function* savesAWidget() {
      const scene = yield* actions(placed);
      scene
        .click(button("Save widget"))
        .expectExact(
          UpdateWidget.make({
            params: { book: "b1", id: "w" },
            payload: { settings, config: { ...config, title: "Rent" } },
          }),
        )
        .resolve(UpdateWidget, widget("summary-card"))
        .expectExact(Router.patchSearch(AppRoute, widgetRoute, { explore: undefined }))
        .resolve(Router.PatchSearch, "navigated");
    }),
  );

  it.effect("leaves a widget's title alone while its name is the same", () =>
    Effect.gen(function* savesAWidgetsSettings() {
      const scene = yield* actions(placed, "Summary");
      scene
        .click(button("Save widget"))
        .expectExact(UpdateWidget.make({ params: { book: "b1", id: "w" }, payload: { settings } }))
        .resolve(UpdateWidget, widget("summary-card"))
        .resolve(Router.PatchSearch, "navigated");
    }),
  );
});
