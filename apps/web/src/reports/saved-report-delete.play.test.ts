import { assert, layer } from "@effect/vitest";
import type { SavedReportInfo } from "@reeve/contract/catalog";
import { Effect, Layer, Ref } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import * as operations from "#api/operations";
import { AppRoute } from "#routes";
import { app, hostAt, inShell } from "#testing/page-setup";
import { CustomReportPage } from "./components/CustomReportPage.ts";
import { SaveReportActions } from "./components/SaveReportActions.ts";
import { newCustomReport } from "./custom-options.ts";
import { ReportSource } from "./source.ts";

const definition = {
  version: 1,
  type: "custom",
  settings: newCustomReport(),
  scope: { accounts: { mode: "all" } },
} as const;

const saved: SavedReportInfo = { id: "r", name: "Shared spending", createdAt: 0, definition };

const answers = (deleted: Ref.Ref<readonly string[]>) =>
  Layer.mergeAll(
    app,
    operations.GetSavedReport.toLayer(() => Effect.succeed(saved)),
    operations.ListAccounts.toLayer(() => Effect.succeed([])),
    operations.ListCategories.toLayer(() => Effect.succeed([])),
    operations.ListPayees.toLayer(() => Effect.succeed([])),
    operations.DeleteSavedReport.toLayer(({ params }) =>
      Ref.update(deleted, (all) => [...all, params.id]).pipe(Effect.as({ deleted: params.id })),
    ),
  );

const page = Effect.fnUntraced(function* page(deleted: Ref.Ref<readonly string[]>) {
  const play = yield* HtmlPlay.make(
    CustomReportPage.pipe(Component.provide(answers(deleted)), inShell),
    { route: AppRoute.ReportCustom({ search: { id: "r" } }) },
  );
  yield* play.expect(HtmlLocator.role("heading", { level: 1, name: "Shared spending" })).toExist();
  return play;
});

const moreSaves = (deleted: Ref.Ref<readonly string[]>) =>
  HtmlPlay.make(SaveReportActions.pipe(Component.provide(answers(deleted)), inShell), {
    route: AppRoute.ReportSummary({ search: { report: "r" } }),
    name: "Shared spending",
    saved: ReportSource.Report({ id: "r", name: "Shared spending", definition }),
    missing: false,
    dirty: false,
    definition,
  });

const button = (name: string) => HtmlLocator.role("button", { name });

const item = HtmlLocator.role("menuitem", { name: "Delete report…" });

const dialog = HtmlLocator.role("alertdialog", { name: "Delete “Shared spending”?" });

const stays = Locator.text("Widgets made from it stay on your dashboards as they are.");

const menus = [
  { menu: "Saved", open: page },
  { menu: "More ways to save", open: moreSaves },
];

layer(hostAt("/reports/custom?id=r"), { buildPerTest: true })("deleting a saved report", (it) => {
  for (const { menu, open } of menus) {
    it.effect(`from "${menu}" asks first, keeps it on Cancel, then opens the library`, () =>
      Effect.gen(function* deletes() {
        const router = yield* Router.Router;
        const deleted = yield* Ref.make<readonly string[]>([]);
        const play = yield* open(deleted);
        yield* play.click(button(menu));
        yield* play.click(item);
        yield* play.expect(dialog).toExist();
        yield* play.expect(stays).toExist();
        yield* play.click(button("Cancel"));
        yield* play.expect(dialog).toBeAbsent();
        assert.deepStrictEqual(yield* Ref.get(deleted), []);
        yield* play.click(button(menu));
        yield* play.click(item);
        yield* play.click(button("Delete"));
        assert.deepStrictEqual(yield* Ref.get(deleted), ["r"]);
        assert.strictEqual(router.location().url, "/reports");
      }),
    );
  }
});
