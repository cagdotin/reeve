import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { BankSync } from "#accounts/components/BankSync";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { HomePage } from "#dashboards/components/HomePage";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { DeleteReportDialog } from "#reports/components/DeleteReportDialog";
import { NetWorthPage } from "#reports/components/NetWorthPage";
import { ReportsPage } from "#reports/components/ReportsPage";
import { TagsPage } from "#reports/components/TagsPage";
import { AppRoute } from "#routes";
import type { AppRouteValue } from "#routes";
import { Theme } from "#theme/components/Theme";
import { account, book, dashboard } from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { Overlays } from "./components/Overlays.ts";
import { Screen } from "./components/Screen.ts";
import { SectionTabs } from "./components/SectionTabs.ts";
import { Sidebar } from "./components/Sidebar.ts";
import { TopBar } from "./components/TopBar.ts";
import { Trail } from "./components/Trail.ts";

const themed = { initial: "system", initialSystemDark: false } as const;

const start = { href: "/", path: "/", index: 0, pushed: true };

const shared = Component.provide([
  { provider: OpenBook, props: () => ({ book }) },
  { provider: Connection, props: () => ({ book: book.id }) },
  { provider: Screen, props: () => ({ initialPhone: false }) },
  { provider: Theme, props: () => themed },
  { provider: Trail, props: () => ({ start }) },
  Overlays,
  BankSync,
  Pane,
]);

const refusing = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(refusing));

const link = (name: string) => HtmlLocator.role("link", { name });

const button = (name: string) => HtmlLocator.role("button", { name });

const section = HtmlLocator.role("navigation", { name: "Section" });

const sectionLinks = Locator.inside(section, HtmlLocator.role("link"));

const routeAt = (address: string): AppRouteValue => Option.getOrThrow(AppRoute.parse(address));

const topBar = (address: string) =>
  HtmlPlay.make(TopBar.pipe(Component.provide(app), shared), {
    route: routeAt(address),
    collapsed: false,
    layered: false,
  });

const definition = {
  version: 1,
  type: "net-worth",
  settings: {},
  scope: { accounts: { mode: "all" } },
} as const;

const host = Layer.mergeAll(
  app,
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: "/" }),
).pipe(Layer.provideMerge(TestHost.layer()));

layer(host, { buildPerTest: true })("moving between pages", (it) => {
  it.effect(
    "the window's header holds search and an Accounts page's tabs, and no Live button",
    () =>
      Effect.gen(function* holds() {
        const play = yield* topBar("/payees");
        yield* play.expect(button("Search and commands")).toBeEnabled();
        yield* play.expect(section).toHaveText(/^TransactionsPayeesRulesSchedules/u);
        yield* play.expect(sectionLinks).toHaveCount(4);
        yield* play.expect(HtmlLocator.role("button", { name: /^Live/u })).toBeAbsent();
      }),
  );

  for (const [address, current] of [
    ["/", "Dashboards"],
    ["/reports", "Reports"],
    ["/reports/tags", "Reports"],
  ] as const) {
    it.effect(`${address} has Home's tabs with ${current} alone current`, () =>
      Effect.gen(function* tabs() {
        const play = yield* HtmlPlay.make(SectionTabs.pipe(Component.provide(app), shared), {
          route: routeAt(address),
        });
        yield* play.expect(section).toHaveText(/^DashboardsReports/u);
        yield* play.expect(sectionLinks).toHaveCount(2);
        yield* play.expect(link("Dashboards")).toHaveAttribute("href", "/");
        yield* play.expect(link("Reports")).toHaveAttribute("href", "/reports");
        for (const tab of ["Dashboards", "Reports"]) {
          yield* tab === current
            ? play.expect(link(tab)).toHaveAttribute("aria-current", "page")
            : play.expect(link(tab)).toHaveAttribute("aria-current", false);
        }
      }),
    );
  }

  it.effect("the sidebar has no Reports and keeps Home current on a report", () =>
    Effect.gen(function* sidebar() {
      const play = yield* HtmlPlay.make(Sidebar.pipe(Component.provide(app), shared), {
        route: AppRoute.ReportTags(),
        collapsed: false,
        layered: false,
      });
      yield* play.expect(link("Home")).toHaveAttribute("aria-current", "page");
      yield* play.expect(link("Budget")).toHaveAttribute("aria-current", false);
      yield* play.expect(link("Reports")).toBeAbsent();
    }),
  );

  it.effect("a report links back to All reports", () =>
    Effect.gen(function* wayBack() {
      const play = yield* HtmlPlay.make(
        TagsPage.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.ListTags.toLayer(() => Effect.succeed([])),
            ),
          ),
          shared,
        ),
        { route: AppRoute.ReportTags() },
      );
      yield* play.expect(link("All reports")).toHaveAttribute("href", "/reports");
      yield* play.expect(HtmlLocator.role("heading", { level: 1, name: "Tags" })).toExist();
    }),
  );

  it.effect("the window's header has no Back button on a report", () =>
    Effect.gen(function* noBack() {
      const play = yield* topBar("/reports/tags");
      yield* play.expect(button("Back")).toBeAbsent();
      yield* play.expect(section).toExist();
    }),
  );

  it.effect("All reports itself has no link back to All reports", () =>
    Effect.gen(function* noWayBack() {
      const play = yield* HtmlPlay.make(
        ReportsPage.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.ListSavedReports.toLayer(() => Effect.succeed([])),
            ),
          ),
          shared,
        ),
        { route: AppRoute.Reports() },
      );
      yield* play.expect(HtmlLocator.role("main")).toHaveText(/Net worth/u);
      yield* play.expect(link("All reports")).toBeAbsent();
    }),
  );

  it.effect("a saved report names itself beside the way back to All reports", () =>
    Effect.gen(function* named() {
      const play = yield* HtmlPlay.make(
        NetWorthPage.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.GetSavedReport.toLayer(({ params }) =>
                Effect.succeed({
                  id: params.id,
                  name: "Family net worth",
                  createdAt: 0,
                  definition,
                }),
              ),
            ),
          ),
          shared,
        ),
        { route: AppRoute.ReportNetWorth({ search: { report: "r1" } }) },
      );
      yield* play.expect(link("All reports")).toHaveAttribute("href", "/reports");
      yield* play.expect(Locator.attr("title", "Family net worth")).toHaveText("Family net worth");
    }),
  );

  it.effect("deleting a saved report leads to All reports", () =>
    Effect.gen(function* deleted() {
      const router = yield* Router.Router;
      const play = yield* HtmlPlay.make(
        DeleteReportDialog.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.DeleteSavedReport.toLayer(({ params }) =>
                Effect.succeed({ deleted: params.id }),
              ),
            ),
          ),
          shared,
        ),
        { open: true, report: { id: "r1", name: "Family net worth" } },
      );
      yield* play.click(button("Delete"));
      assert.strictEqual(router.location().url, "/reports");
    }),
  );

  for (const [route, named, opens] of [
    [AppRoute.Home(), "Today", "the default dashboard"],
    [AppRoute.Home({ search: { dashboard: "Bills" } }), "Bills", "the dashboard its address names"],
  ] as const) {
    it.effect(`Home opens ${opens} and names it in the selector`, () =>
      Effect.gen(function* opened() {
        const play = yield* HtmlPlay.make(
          HomePage.pipe(
            Component.provide(
              Layer.mergeAll(
                app,
                operations.ListDashboards.toLayer(() =>
                  Effect.succeed([dashboard("Bills"), dashboard("Today", { isDefault: true })]),
                ),
                operations.ListAccounts.toLayer(() => Effect.succeed([account("Checking")])),
              ),
            ),
            shared,
          ),
          { route },
        );
        yield* play
          .expect(HtmlLocator.role("button", { name: /^Dashboard: /u }))
          .toHaveText(new RegExp(named, "u"));
      }),
    );
  }
});
