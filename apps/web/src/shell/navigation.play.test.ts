import { layer } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import * as operations from "#api/operations";
import { HomePage } from "#dashboards/components/HomePage";
import { AppRoute } from "#routes";
import { Screen } from "./components/Screen.ts";
import type { AppRouteValue } from "#routes";
import { account, dashboard } from "#testing/fixtures";
import { app, hostAt, shellProviders } from "#testing/page-setup";
import { SectionTabs } from "./components/SectionTabs.ts";
import { Sidebar } from "./components/Sidebar.ts";
import { TopBar } from "./components/TopBar.ts";

const onComputer = Component.provide([
  { provider: Screen, props: () => ({ initialPhone: false }) },
  ...shellProviders,
]);

const link = (name: string) => HtmlLocator.role("link", { name });

const button = (name: string) => HtmlLocator.role("button", { name });

const section = HtmlLocator.role("navigation", { name: "Section" });

const sectionLinks = Locator.inside(section, HtmlLocator.role("link"));

const routeAt = (address: string): AppRouteValue => Option.getOrThrow(AppRoute.parse(address));

const topBar = (address: string) =>
  HtmlPlay.make(TopBar.pipe(Component.provide(app), onComputer), {
    route: routeAt(address),
    collapsed: false,
    folds: true,
  });

layer(hostAt("/"), { buildPerTest: true })("moving between pages", (it) => {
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
        const play = yield* HtmlPlay.make(SectionTabs.pipe(Component.provide(app), onComputer), {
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
      const play = yield* HtmlPlay.make(Sidebar.pipe(Component.provide(app), onComputer), {
        route: AppRoute.ReportTags(),
        collapsed: false,
        layered: false,
      });
      yield* play.expect(link("Home")).toHaveAttribute("aria-current", "page");
      yield* play.expect(link("Budget")).toHaveAttribute("aria-current", false);
      yield* play.expect(link("Reports")).toBeAbsent();
    }),
  );

  it.effect("a widget's report belongs to Dashboards, the tab that leads back to it", () =>
    Effect.gen(function* widgetReport() {
      const play = yield* HtmlPlay.make(SectionTabs.pipe(Component.provide(app), onComputer), {
        route: AppRoute.ReportNetWorth({ search: { widget: "w1" } }),
      });
      yield* play.expect(link("Dashboards")).toHaveAttribute("aria-current", "page");
      yield* play.expect(link("Dashboards")).toHaveAttribute("title", "Back to Dashboards");
      yield* play.expect(link("Reports")).toHaveAttribute("aria-current", false);
    }),
  );

  for (const address of ["/reports/tags", "/receipts/r1", "/products/p1"]) {
    it.effect(`${address} keeps its tabs and says its name after them`, () =>
      Effect.gen(function* opened() {
        const play = yield* topBar(address);
        yield* play.expect(sectionLinks).toHaveCount(2);
        yield* play.expect(Locator.attr("data-slot", "open-name")).toExist();
        yield* play.expect(button("Back")).toBeAbsent();
      }),
    );
  }

  for (const address of ["/reports", "/receipts", "/payees", "/accounts/a1", "/settings/banks"]) {
    it.effect(`${address} shows no name after its tabs`, () =>
      Effect.gen(function* listed() {
        const play = yield* topBar(address);
        yield* play.expect(Locator.attr("data-slot", "open-name")).toBeAbsent();
      }),
    );
  }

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
            onComputer,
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
