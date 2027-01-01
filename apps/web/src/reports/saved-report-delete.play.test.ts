import { assert, layer } from "@effect/vitest";
import type { SavedReportInfo } from "@reeve/contract/catalog";
import { Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { book, dashboard, widget } from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { CustomReportPage } from "./components/CustomReportPage.ts";
import { SaveReportActions } from "./components/SaveReportActions.ts";
import { newCustomReport } from "./custom-options.ts";
import { ReportSource } from "./source.ts";

const refusing = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(refusing));

const definition = {
  version: 1,
  type: "custom",
  settings: newCustomReport(),
  scope: { accounts: { mode: "all" } },
} as const;

const saved: SavedReportInfo = { id: "r", name: "Shared spending", createdAt: 0, definition };

const card = widget("custom-report", {
  id: "w",
  definition,
  config: {
    version: 1,
    title: "Spending card",
    presentation: {},
    scope: { accounts: { mode: "inherit" } },
  },
});

const answers = (deleted: Ref.Ref<readonly string[]>) =>
  Layer.mergeAll(
    app,
    operations.GetSavedReport.toLayer(() => Effect.succeed(saved)),
    operations.ListDashboards.toLayer(() =>
      Effect.succeed([dashboard("d", { name: "My dashboard", widgets: [card] })]),
    ),
    operations.ListAccounts.toLayer(() => Effect.succeed([])),
    operations.ListCategories.toLayer(() => Effect.succeed([])),
    operations.ListPayees.toLayer(() => Effect.succeed([])),
    operations.DeleteSavedReport.toLayer(({ params }) =>
      Ref.update(deleted, (all) => [...all, params.id]).pipe(Effect.as({ deleted: params.id })),
    ),
  );

const shared = Component.provide([
  { provider: OpenBook, props: () => ({ book }) },
  { provider: Connection, props: () => ({ book: book.id }) },
]);

const page = (deleted: Ref.Ref<readonly string[]>, search: { id?: string; widget?: string }) =>
  HtmlPlay.make(CustomReportPage.pipe(Component.provide(answers(deleted)), shared), {
    route: AppRoute.ReportCustom({ search }),
  });

const moreSaves = (deleted: Ref.Ref<readonly string[]>) =>
  HtmlPlay.make(SaveReportActions.pipe(Component.provide(answers(deleted)), shared), {
    route: AppRoute.ReportSummary({ search: { report: "r" } }),
    name: "Shared spending",
    saved: ReportSource.Report({ id: "r", name: "Shared spending", definition }),
    missing: false,
    dirty: false,
    definition,
  });

const host = Layer.mergeAll(
  app,
  Router.memory({ routes: AppRoute, url: "/reports/custom?id=r" }),
).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string) => HtmlLocator.role("button", { name });

const item = HtmlLocator.role("menuitem", { name: "Delete report…" });

const dialog = HtmlLocator.role("alertdialog", { name: "Delete “Shared spending”?" });

const stays = Locator.text("Widgets made from it stay on your dashboards as they are.");

const menus = [
  { menu: "Saved", open: (deleted: Ref.Ref<readonly string[]>) => page(deleted, { id: "r" }) },
  { menu: "More ways to save", open: moreSaves },
];

layer(host, { buildPerTest: true })("deleting a saved report", (it) => {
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

  it.effect("leaves a widget made from it to open under the widget's title", () =>
    Effect.gen(function* opens() {
      const deleted = yield* Ref.make<readonly string[]>([]);
      const play = yield* page(deleted, { widget: "w" });
      yield* play
        .expect(HtmlLocator.role("heading", { level: 1, name: "Spending card" }))
        .toExist();
    }),
  );
});
