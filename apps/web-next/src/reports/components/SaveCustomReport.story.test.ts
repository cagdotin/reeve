import type { SavedReport } from "@reeve/contract/catalog";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book } from "#testing/fixtures";
import { newCustomReport } from "../custom-options.ts";
import { CreateSavedReport } from "../services/CreateSavedReport.ts";
import { UpdateSavedReport } from "../services/UpdateSavedReport.ts";
import { SaveCustomMessage, SaveCustomReport } from "./SaveCustomReport.ts";

const settings = { ...newCustomReport(), groupBy: "Payee" } as const;

const scope = { mode: "budgeted" } as const;

const definition = { version: 1, type: "custom", settings, scope: { accounts: scope } } as const;

const saved: SavedReport = { id: "r1", name: "Food", createdAt: 0, definition };

const route = AppRoute.ReportCustom({ search: { id: "r1" } });

const start = (held: SavedReport | null) =>
  Story.make(SaveCustomReport, { route, saved: held, dirty: held !== null, settings, scope }).pipe(
    Effect.map((story) => story.shared(OpenBook, book)),
  );

const picked = (item: "save" | "save-as" | "rename") => SaveCustomMessage.PickedItem({ item });

const placement = { id: "w", pageId: "p", host: null, pageName: "Today", title: "Food" };

const update = (payload: { readonly name: string } | { readonly settings: typeof settings }) =>
  UpdateSavedReport.make({ params: { book: "b1", id: "r1" }, payload });

describe("saving a custom report", () => {
  it.effect("saves at once when no widget shows it, then drops the exploration", () =>
    Effect.gen(function* saves() {
      const story = yield* start(saved);

      story
        .loaded("usage", { reportId: "r1", placements: [] })
        .send(picked("save"))
        .expectExact(update({ settings }))
        .resolve(UpdateSavedReport, saved)
        .expectExact(Router.patchSearch(AppRoute, route, { explore: undefined }))
        .resolve(Router.PatchSearch, "navigated");
    }),
  );

  it.effect("asks first when a widget shows it, and can save a copy instead", () =>
    Effect.gen(function* asks() {
      const story = yield* start(saved);

      story
        .loaded("usage", { reportId: "r1", placements: [placement] })
        .send(picked("save"))
        .send(SaveCustomMessage.RequestedSaveAs())
        .send(SaveCustomMessage.NamedReport({ name: "Copy" }))
        .expectExact(
          CreateSavedReport.make({ params: { book: "b1" }, payload: { name: "Copy", definition } }),
        )
        .resolve(CreateSavedReport, { ...saved, id: "r2" })
        .expectExact(Router.replace(AppRoute, AppRoute.ReportCustom({ search: { id: "r2" } })))
        .resolve(Router.Replace, "navigated");
    }),
  );

  it.effect("renames without saving the settings shown", () =>
    Effect.gen(function* renames() {
      const story = yield* start(saved);

      story
        .loaded("usage", { reportId: "r1", placements: [placement] })
        .send(picked("rename"))
        .send(SaveCustomMessage.NamedReport({ name: "Eating" }))
        .expectExact(update({ name: "Eating" }))
        .resolve(UpdateSavedReport, saved);
    }),
  );
});
