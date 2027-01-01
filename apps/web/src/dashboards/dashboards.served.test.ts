import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { today } from "@reeve/contract/rules";
import { newBook } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const item = (name: string) => HtmlLocator.role("menuitem", { name });

const card = (name: string) => HtmlLocator.role("region", { name });

const announcement = Locator.attr("aria-live", "polite");

const grid = Locator.make("the dashboard's grid", (root) =>
  Locator.className("relative")
    .all(root)
    .filter((each) => announcement.all(each).length > 0)
    .slice(-1),
);

const bookWithMonth = Effect.gen(function* bookWithMonth() {
  const { open, run } = yield* newBook;
  const { id: account } = yield* run("create_account", { name: "Checking", balance: 250_000 });
  const widgetsOf = (dashboard: string) =>
    run("list_dashboard_pages", {}).pipe(
      Effect.map((all) => all.find(({ id }) => id === dashboard)?.widgets ?? []),
    );
  return { open, run, account, widgetsOf };
});

it.live("Home widgets can be added to and removed from any dashboard", () =>
  Effect.gen(function* adds() {
    const { account, open, run, widgetsOf } = yield* bookWithMonth;
    const groups = yield* run("list_categories", {});
    const groupId = groups.find(({ isIncome }) => !isIncome)?.id ?? assert.fail("no group");
    const { id: category } = yield* run("create_category", { name: "Groceries", groupId });
    yield* run("create_transaction", { account, category, date: today(), amount: -4500 });
    const { id } = yield* run("create_dashboard_page", { name: "Mine" });
    const page = yield* open(`/?dashboard=${id}`);
    for (const label of ["This month", "Categories", "Accounts", "Coming up"]) {
      yield* page.click(button("Add widget"));
      yield* page.click(button(`Add ${label}`));
      yield* page.expect(HtmlLocator.role("dialog")).toBeAbsent();
    }
    yield* page.measure(grid, 1200);
    yield* page.expect(Locator.inside(card("Categories"), button(/Groceries/u))).toExist();
    const checking = HtmlLocator.role("link", { name: /Checking/u });
    yield* page.expect(Locator.inside(card("Accounts"), checking)).toExist();
    yield* page.click(button("Actions for Accounts"));
    yield* page.click(item("Remove"));
    yield* page.expect(card("Accounts")).toBeAbsent();
    yield* page.expect(card("Categories")).toExist();
    assert.sameMembers(
      (yield* widgetsOf(id)).map(({ type }) => type),
      ["category-pace", "home-insight", "upcoming-transactions"],
    );
  }),
);

it.live("widget settings change one placement without drawing the others anew", () =>
  Effect.gen(function* settings() {
    const { open, run } = yield* bookWithMonth;
    const { id: pageId } = yield* run("create_dashboard_page", { name: "Widgets" });
    const config = {
      version: 1,
      title: "All money",
      presentation: {},
      scope: { accounts: { mode: "inherit" } },
    } as const;
    yield* run("add_widget", {
      pageId,
      type: "summary-card",
      settings: { content: { type: "sum" } },
      config,
    });
    yield* run("add_widget", {
      pageId,
      type: "recent-transactions",
      config: { ...config, title: null, settings: {} },
    });
    const page = yield* open(`/?dashboard=${pageId}`);
    yield* page.measure(grid, 1200);
    const recent = card("Latest transactions");
    yield* page.expect(recent).toHaveText(/Starting Balance/u);
    const drawn = page.root.get(recent);
    yield* page.click(button("Actions for All money"));
    yield* page.click(item("Widget settings…"));
    const dialog = HtmlLocator.role("dialog", { name: "Widget settings" });
    yield* page.type(
      Locator.inside(dialog, HtmlLocator.role("textbox", { name: "Title" })),
      "Cash on hand",
    );
    yield* page.click(Locator.inside(dialog, button("Save")));
    yield* page.expect(card("Cash on hand")).toHaveText(/2,500\.00/u);
    assert.strictEqual(page.root.get(recent), drawn);
  }),
);

it.live("reset asks first, says what it replaces, and undoes in one step", () =>
  Effect.gen(function* resets() {
    const { open, run, widgetsOf } = yield* bookWithMonth;
    const [home] = yield* run("list_dashboard_pages", {});
    const accounts = home?.widgets.find(({ type }) => type === "account-balances");
    assert(home !== undefined && accounts !== undefined);
    yield* run("remove_widget", { id: accounts.id });
    const kept = yield* widgetsOf(home.id);
    const page = yield* open("/");
    yield* page.measure(grid, 1200);
    const ask = Effect.gen(function* ask() {
      yield* page.click(button("Dashboard actions"));
      yield* page.click(item("Reset to Today’s widgets…"));
    });
    yield* page.expect(card("This month")).toExist();
    yield* page.expect(card("Accounts")).toBeAbsent();
    yield* ask;
    yield* page
      .expect(HtmlLocator.role("alertdialog"))
      .toHaveText(new RegExp(`Its ${kept.length} widgets are replaced`, "u"));
    yield* page.click(button("Cancel"));
    assert.deepStrictEqual(yield* widgetsOf(home.id), kept);
    yield* ask;
    yield* page.click(button("Reset"));
    yield* page.expect(card("Accounts")).toExist();
    assert.lengthOf(yield* widgetsOf(home.id), kept.length + 1);
    yield* page.press("z", { meta: true });
    yield* page.expect(card("Accounts")).toBeAbsent();
    assert.sameDeepMembers([...(yield* widgetsOf(home.id))], [...kept]);
  }),
);
