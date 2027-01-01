import { assert, describe, it } from "@effect/vitest";
import { book } from "#testing/fixtures";
import { REPORT_LIBRARY } from "#reports/library";
import { DESTINATIONS } from "#shell/nav";
import { startingTrail } from "#shell/trail";
import { launcherPages, topActions } from "./actions.ts";
import { readRecent, sectionsOf, withRecent } from "./launcher.ts";
import type { LauncherView } from "./launcher.ts";

const sources = {
  book,
  choosesTheme: true,
  trail: startingTrail({ href: "/", path: "/", index: 0, pushed: true }),
  accounts: [{ id: "a1", name: "Checking" }],
  books: [{ id: "b1", name: "My Budget" }],
  dashboards: [{ id: "d1", name: "Bills" }],
  savedReports: [{ id: "r1", name: "Trips", type: "custom" }],
  docs: [{ path: "/docs", title: "reeve docs" }],
};

const view = (change: Partial<LauncherView> = {}): LauncherView => ({
  actions: topActions(sources),
  pages: launcherPages(sources),
  page: null,
  query: "",
  recent: [],
  ...change,
});

const labels = (change?: Partial<LauncherView>) =>
  sectionsOf(view(change)).map(({ items, title }) => [title, items.map(({ label }) => label)]);

describe("the launcher", () => {
  it("opens on Go to, Browse and Actions, with Recent first once there is any", () => {
    assert.deepStrictEqual(
      sectionsOf(view()).map(({ title }) => title),
      ["Go to", "Browse", "Actions"],
    );
    assert.deepStrictEqual(labels({ recent: ["account:a1", "gone"] })[0], ["Recent", ["Checking"]]);
  });

  it("searches every page from the top, and rows that only open a page are no result", () => {
    assert.deepStrictEqual(labels({ query: "check" }), [["Results", ["Checking"]]]);
    assert.deepStrictEqual(labels({ query: "trips" }), [["Results", ["Trips"]]]);
    assert.notInclude(labels({ query: "dashboards" })[0]?.[1], "Documents");
    assert.deepStrictEqual(labels({ query: "zzz" }), []);
  });
  it("puts a label that starts with the text before one that only mentions it", () => {
    assert.strictEqual(sectionsOf(view({ query: "rules" }))[0]?.items[0]?.label, "Rules");
  });
  it("finds every page and report by its name, at its own address", () => {
    for (const { label, to } of [
      ...DESTINATIONS.flatMap((destination): readonly { label: string; to: string }[] =>
        destination.tabs.length === 0 ? [destination] : destination.tabs,
      ),
      ...REPORT_LIBRARY.flatMap(({ reports }) => reports),
    ]) {
      const first = sectionsOf(view({ query: label }))
        .flatMap(({ items }) => items)
        .find((item) => item.label.startsWith(label));
      assert.deepStrictEqual(first?.deed, { kind: "go", to }, label);
    }
  });

  it("searches only the page it stepped into", () => {
    assert.deepStrictEqual(labels({ page: "accounts" }), [["Accounts", ["Checking"]]]);
    assert.deepStrictEqual(labels({ page: "accounts", query: "rules" }), []);
  });

  it("offers the item spending report and the receipts", () => {
    for (const query of ["item spending", "receipts"]) {
      assert.isNotEmpty(labels({ query }), query);
    }
  });

  it("starts a receipt or a product from any page", () => {
    for (const [query, to] of [
      ["new receipt", "/receipts?new=yes"],
      ["new product", "/products?new=yes"],
    ] as const) {
      assert.deepStrictEqual(sectionsOf(view({ query }))[0]?.items[0]?.deed, { kind: "go", to });
    }
  });

  it("remembers the last three picks, newest first and once each", () => {
    let recent = readRecent(null);
    for (const id of ["a", "b", "c", "b", "d"]) {
      recent = withRecent(recent, id);
    }
    assert.deepStrictEqual(recent, ["d", "b", "c"]);
  });
});
