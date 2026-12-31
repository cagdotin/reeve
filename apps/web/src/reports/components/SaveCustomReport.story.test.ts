import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { CreateSavedReport, UpdateSavedReport, UpdateWidget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book, widget } from "#testing/fixtures";
import { newCustomReport } from "../custom-options.ts";
import { ReportSource } from "../source.ts";
import type { ReportSourceValue } from "../source.ts";
import { SaveCustomMessage, SaveCustomReport } from "./SaveCustomReport.ts";

const settings = { ...newCustomReport(), groupBy: "Payee" } as const;

const scope = { mode: "budgeted" } as const;

const definition = { version: 1, type: "custom", settings, scope: { accounts: scope } } as const;

const saved = ReportSource.Report({ id: "r1", name: "Food", definition });

const config = {
  version: 1,
  title: "Food",
  presentation: {},
  scope: { accounts: { mode: "inherit" } },
} as const;

const placed = ReportSource.Widget({
  id: "w",
  name: "Food",
  definition,
  config,
  dashboard: { id: "p", name: "Today" },
});

const kept = { id: "r1", name: "Food", createdAt: 0, definition };

const route = AppRoute.ReportCustom({ search: { id: "r1" } });

const start = (held: ReportSourceValue | null) =>
  Story.make(SaveCustomReport, { route, saved: held, dirty: held !== null, settings, scope }).pipe(
    Effect.map((story) => story.shared(OpenBook, book)),
  );

const picked = (item: "save" | "save-as" | "rename") => SaveCustomMessage.PickedItem({ item });

const update = (payload: { readonly name: string } | { readonly settings: typeof settings }) =>
  UpdateSavedReport.make({ params: { book: "b1", id: "r1" }, payload });

const change = (payload: Parameters<typeof UpdateWidget.make>[0]["payload"]) =>
  UpdateWidget.make({ params: { book: "b1", id: "w" }, payload });

describe("saving a custom report", () => {
  it.effect("saves at once, then drops the exploration", () =>
    Effect.gen(function* saves() {
      const story = yield* start(saved);
      story
        .send(picked("save"))
        .expectExact(update({ settings }))
        .resolve(UpdateSavedReport, kept)
        .expectExact(Router.patchSearch(AppRoute, route, { explore: undefined }))
        .resolve(Router.PatchSearch, "navigated");
    }),
  );

  it.effect("saves a copy under a new name, and opens it", () =>
    Effect.gen(function* savesACopy() {
      const story = yield* start(saved);
      story
        .send(picked("save-as"))
        .send(SaveCustomMessage.NamedReport({ name: "Copy" }))
        .expectExact(
          CreateSavedReport.make({ params: { book: "b1" }, payload: { name: "Copy", definition } }),
        )
        .resolve(CreateSavedReport, { ...kept, id: "r2" })
        .expectExact(Router.replace(AppRoute, AppRoute.ReportCustom({ search: { id: "r2" } })))
        .resolve(Router.Replace, "navigated");
    }),
  );

  it.effect("renames without saving the settings shown", () =>
    Effect.gen(function* renames() {
      const story = yield* start(saved);
      story
        .send(picked("rename"))
        .send(SaveCustomMessage.NamedReport({ name: "Eating" }))
        .expectExact(update({ name: "Eating" }))
        .resolve(UpdateSavedReport, kept);
    }),
  );

  it.effect("saves and renames only the widget it was opened from", () =>
    Effect.gen(function* savesAWidget() {
      const story = yield* start(placed);
      story
        .send(picked("save"))
        .expectExact(change({ settings }))
        .resolve(UpdateWidget, widget("custom-report"))
        .resolve(Router.PatchSearch, "navigated")
        .send(picked("rename"))
        .send(SaveCustomMessage.NamedReport({ name: "Eating" }))
        .expectExact(change({ config: { ...config, title: "Eating" } }))
        .resolve(UpdateWidget, widget("custom-report"));
    }),
  );
});
