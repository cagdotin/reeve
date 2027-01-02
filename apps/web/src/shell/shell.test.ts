import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { AppRoute } from "#routes";
import { docTabs } from "#docs/doc-tabs";
import { foldOf, layoutOf } from "./layout.ts";
import { DESTINATIONS, destinationOf, leadOf } from "./nav.ts";
import { pathOf } from "./place.ts";
import {
  canGoBack,
  canGoForward,
  destinationHref,
  listHref,
  startingTrail,
  tabHref,
  visited,
} from "./trail.ts";
import type { Trail, Visit } from "./trail.ts";

const visit = (href: string, index: number, pushed = true): Visit => ({
  href,
  path: href.split("?")[0] ?? href,
  index,
  pushed,
});

const walk = (start: string, ...next: readonly string[]): Trail => {
  let trail = startingTrail(visit(start, 0));
  for (const [index, href] of next.entries()) {
    trail = visited(trail, visit(href, index + 1));
  }
  return trail;
};

const home = DESTINATIONS.find(({ id }) => id === "home");

const [dashboards, reports] = home?.tabs ?? [];

describe("the one registry of pages", () => {
  it("leads to an address that is a page, from every destination and tab", () => {
    for (const { tabs, to } of DESTINATIONS) {
      for (const address of [to, ...tabs.map((tab) => tab.to)]) {
        const route = Option.getOrThrow(AppRoute.parse(address));
        assert.notStrictEqual(route._tag, "NotFound", address);
        assert.strictEqual(pathOf(route), address);
      }
    }
  });

  it("holds every destination in order, and knows where a purchase page belongs", () => {
    assert.deepStrictEqual(
      DESTINATIONS.map(({ id }) => id),
      ["home", "budget", "accounts", "purchases", "docs", "settings"],
    );
    for (const path of ["/receipts", "/receipts/old", "/products/old"]) {
      assert.strictEqual(destinationOf(path)?.id, "purchases", path);
    }
    assert.strictEqual(destinationOf("/reports/items")?.id, "home");
    assert.strictEqual(destinationOf("/reports/spending")?.id, "home");
  });

  it("gives every hotkey one place", () => {
    const keys = DESTINATIONS.flatMap(({ hotkey, tabs }) => [
      hotkey,
      ...tabs.flatMap((tab) => tab.hotkey ?? []),
    ]);
    assert.include(keys, "r");
    assert.strictEqual(new Set(keys).size, keys.length);
  });

  it("gives a page its destination's tabs, or nothing", () => {
    for (const [path, id] of [
      ["/", "home"],
      ["/reports/cash-flow", "home"],
      ["/accounts/abc", "accounts"],
      ["/rules", "accounts"],
      ["/settings/banks", "settings"],
    ] as const) {
      const lead = leadOf(path);
      assert.strictEqual(lead.kind === "tabs" ? lead.destination.id : lead.kind, id, path);
    }
    for (const [path, open] of [
      ["/receipts", false],
      ["/receipts/r1", true],
      ["/products/p1", true],
      ["/reports/cash-flow", true],
      ["/accounts/abc", false],
      ["/settings/banks", false],
    ] as const) {
      const lead = leadOf(path);
      assert.strictEqual(lead.kind === "tabs" && lead.open, open, path);
    }
    const widgetReport = leadOf("/reports/cash-flow", true);
    assert.strictEqual(
      widgetReport.kind === "tabs" ? widgetReport.tab?.label : undefined,
      "Dashboards",
    );
    for (const path of ["/budget", "/docs/rules/shell", "/nowhere"]) {
      assert.strictEqual(leadOf(path).kind, "none", path);
    }
  });
});

const openTab = (path: string) => docTabs(path)?.find(({ active }) => active)?.label;

describe("the docs in the frame", () => {
  it("fill the window on their front page, and bring their list under it", () => {
    assert.deepStrictEqual(layoutOf("/docs"), { bare: true, docs: true, layered: false });
    assert.deepStrictEqual(layoutOf("/docs/nowhere"), { bare: true, docs: true, layered: false });
    assert.deepStrictEqual(layoutOf("/docs/rules/shell"), {
      bare: false,
      docs: true,
      layered: true,
    });
    assert.deepStrictEqual(layoutOf("/settings/general"), {
      bare: false,
      docs: false,
      layered: true,
    });
    assert.deepStrictEqual(layoutOf("/budget"), { bare: false, docs: false, layered: false });
  });

  it("fold on their own, apart from the app's sidebar", () => {
    const folding = { folded: true, docsFolded: false, quiet: false };
    const document = "/docs/rules/shell";
    assert.deepStrictEqual(foldOf(document, folding), { folds: true, collapsed: false });
    assert.deepStrictEqual(foldOf("/budget", folding), { folds: true, collapsed: true });
    const docsFolded = { folded: false, docsFolded: true, quiet: false };
    assert.deepStrictEqual(foldOf(document, docsFolded), { folds: true, collapsed: true });
    assert.deepStrictEqual(foldOf("/budget", docsFolded), { folds: true, collapsed: false });
    assert.deepStrictEqual(foldOf("/docs", docsFolded), { folds: false, collapsed: true });
    assert.deepStrictEqual(foldOf("/settings/general", folding), {
      folds: false,
      collapsed: false,
    });
  });

  it("keep their list open where the bar has no toggle to bring it back", () => {
    const quiet = { folded: true, docsFolded: true, quiet: true };
    assert.deepStrictEqual(foldOf("/docs/rules/shell", quiet), { folds: false, collapsed: false });
  });

  it("have tabs on every document, with the rules and plans under Technical", () => {
    assert.isUndefined(docTabs("/docs"));
    assert.isUndefined(docTabs("/budget"));
    assert.strictEqual(openTab("/docs/guides/budget"), "Guides");
    assert.strictEqual(openTab("/docs/rules/shell"), "Technical");
    assert.strictEqual(openTab("/docs/specs/purchases-needs"), "Technical");
  });
});

describe("the trail of visits", () => {
  it("returns Home to the dashboard last shown, and Reports to the whole list", () => {
    const trail = walk("/", "/reports/net-worth?report=r1", "/?dashboard=d2", "/budget");
    assert.isDefined(home);
    assert.isDefined(dashboards);
    assert.isDefined(reports);
    if (home !== undefined && dashboards !== undefined && reports !== undefined) {
      assert.strictEqual(destinationHref(trail, home), "/?dashboard=d2");
      assert.strictEqual(tabHref(trail, dashboards), "/?dashboard=d2");
      assert.strictEqual(tabHref(trail, reports), "/reports");
    }
  });

  it("leads back to a list as it was left, while its tab opens it plain", () => {
    const trail = walk("/receipts?range=6", "/receipts/r1");
    const receipts = DESTINATIONS.flatMap(({ tabs }) => tabs).find(({ to }) => to === "/receipts");
    assert.isDefined(receipts);
    if (receipts !== undefined) {
      assert.strictEqual(listHref(trail, receipts), "/receipts?range=6");
      assert.strictEqual(tabHref(trail, receipts), "/receipts");
    }
  });

  it("leads back from Settings and Docs to the page before them", () => {
    const trail = walk("/budget", "/payees?account=a1", "/settings/general", "/settings/banks");
    assert.strictEqual(trail.returnTo, "/payees?account=a1");
    assert.strictEqual(trail.returnIndex, 1);
  });

  it("knows no entry to go back to once Settings is all there is, or has overwritten it", () => {
    assert.isNull(startingTrail(visit("/settings/general", 4)).returnIndex);
    const later = walk("/settings/general", "/budget");
    assert.strictEqual(later.returnIndex, 1);
    const back = visited(later, visit("/settings/general", 0, false));
    const over = visited(back, visit("/settings/banks", 1));
    assert.deepStrictEqual([over.returnTo, over.returnIndex], ["/budget", null]);
  });

  it("goes forward only to pages already seen, until a new one is opened", () => {
    const there = visited(startingTrail(visit("/budget", 0)), visit("/", 1));
    const back = visited(there, visit("/budget", 0, false));
    assert.deepStrictEqual([canGoBack(there), canGoForward(there)], [true, false]);
    assert.deepStrictEqual([canGoBack(back), canGoForward(back)], [false, true]);
    assert.isFalse(canGoForward(visited(back, visit("/rules", 1))));
  });
});
