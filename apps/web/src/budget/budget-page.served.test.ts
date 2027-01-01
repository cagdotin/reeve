import { assert, it } from "@effect/vitest";
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import { monthName } from "@reeve/contract/targets";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { newBook } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const box = (name: string) => HtmlLocator.role("textbox", { name });

const dialog = (name: string) => HtmlLocator.role("dialog", { name });

const item = (name: string | RegExp) => HtmlLocator.role("menuitem", { name });

const option = (name: string) => HtmlLocator.role("option", { name });

const view = button(/^Budget view/u);

const month = currentMonth();

const bookWithAccount = Effect.gen(function* bookWithAccount() {
  const { open, run } = yield* newBook;
  const { id: account } = yield* run("create_account", { name: "Checking", balance: 100_000 });
  const groups = yield* run("list_categories", {});
  return {
    open,
    run,
    account,
    groups,
    categories: groups.flatMap((group) => group.categories),
    spending: groups.find((group) => !group.isIncome)?.categories ?? [],
  };
});

it.live("a category's budget menu changes only that category", () =>
  Effect.gen(function* zeroes() {
    const { open, run, spending } = yield* bookWithAccount;
    const [first, second] = spending;
    assert(first !== undefined && second !== undefined);
    yield* run("set_budget", { month, category: first.id, amount: 5000 });
    yield* run("set_budget", { month, category: second.id, amount: 7000 });
    const page = yield* open("/budget");
    const cell = box(`${first.name} budgeted in ${month}`);
    yield* page.expect(cell).toHaveValue("50.00");
    yield* page.click(button(`${first.name} budget actions for ${month}`));
    yield* page.click(item("Set budgets to zero"));
    yield* page.expect(cell).toHaveValue("");
    yield* page.expect(box(`${second.name} budgeted in ${month}`)).toHaveValue("70.00");
  }),
);

it.live("applying targets from a category's card budgets only that category", () =>
  Effect.gen(function* applies() {
    const { open, run, spending } = yield* bookWithAccount;
    const [first, second] = spending;
    assert(first !== undefined && second !== undefined);
    for (const { id } of [first, second]) {
      yield* run("set_note", { id, note: "#template 50" });
    }
    const page = yield* open("/budget");
    yield* page.click(button(`${first.name} options`));
    yield* page.click(
      Locator.inside(dialog(first.name), button(`Apply targets to ${monthName(month)}`)),
    );
    yield* page.expect(box(`${first.name} budgeted in ${month}`)).toHaveValue("50.00");
    yield* page.expect(box(`${second.name} budgeted in ${month}`)).toHaveValue("");
  }),
);

it.live("the budget's months and hidden categories are options in one menu", () =>
  Effect.gen(function* views() {
    const { open, run, spending } = yield* bookWithAccount;
    const [first] = spending;
    assert(first !== undefined);
    yield* run("update_category", { id: first.id, hidden: true });
    const page = yield* open("/budget");
    const hidden = box(`${first.name} budgeted in ${month}`);
    const shownMonth = () => new URL(page.url(), "http://reeve").searchParams.get("month");
    yield* page.expect(hidden).toBeAbsent();
    yield* page.click(view);
    yield* page.click(item(/^Next month/u));
    assert.strictEqual(shownMonth(), addMonths(month, 1));
    const two = HtmlLocator.role("menuitemradio", { name: "2 months" });
    yield* page.click(two);
    yield* page.expect(two).toHaveAttribute("aria-checked", "true");
    yield* page.expect(button(/^Budget view.*–/u)).toExist();
    yield* page.click(item(/^This month/u));
    assert.strictEqual(shownMonth(), month);
    yield* page.click(HtmlLocator.role("menuitemcheckbox", { name: "Show hidden categories" }));
    yield* page.expect(hidden).toExist();
  }),
);

it.live("an overspent category is covered from another", () =>
  Effect.gen(function* covers() {
    const { open, run, account, spending } = yield* bookWithAccount;
    const [first, second] = spending;
    assert(first !== undefined && second !== undefined);
    yield* run("set_budget", { month, category: second.id, amount: 9000 });
    yield* run("create_transaction", {
      account,
      date: today(),
      amount: -2500,
      category: first.id,
    });
    const page = yield* open("/budget");
    const balance = (name: string) => button(`${name} balance`);
    yield* page.expect(balance(first.name)).toHaveText("-25.00");
    yield* page.click(balance(first.name));
    yield* page.click(item("Cover overspending"));
    const asked = dialog(`Cover ${first.name}'s overspending`);
    yield* page.click(Locator.inside(asked, HtmlLocator.role("combobox", { name: "From" })));
    yield* page.click(option(second.name));
    yield* page.click(Locator.inside(asked, button("Cover")));
    yield* page.expect(balance(first.name)).toHaveText("0.00");
    yield* page.expect(balance(second.name)).toHaveText("65.00");
  }),
);

it.live("income groups and categories offer only what income can do in the grid", () =>
  Effect.gen(function* income() {
    const { open, groups } = yield* bookWithAccount;
    const earning = groups.find((group) => group.isIncome);
    const salary = earning?.categories[0];
    assert(earning !== undefined && salary !== undefined);
    const page = yield* open("/budget");
    const options = (row: string, name: string) =>
      Locator.inside(Locator.attr("data-drag-row", row), button(`${name} options`));
    const groupCard = dialog(earning.name);
    yield* page.click(options(`group:${earning.id}`, earning.name));
    yield* page.expect(Locator.inside(groupCard, button("Add category"))).toExist();
    yield* page.expect(Locator.inside(groupCard, button("Delete"))).toBeAbsent();
    yield* page.expect(Locator.inside(groupCard, button("Hide"))).toBeAbsent();
    yield* page.click(options(`group:${earning.id}`, earning.name));
    yield* page.expect(groupCard).toBeAbsent();
    const card = dialog(salary.name);
    yield* page.expect(box(`${salary.name} budgeted in ${month}`)).toBeAbsent();
    yield* page.click(options(`category:${salary.id}`, salary.name));
    yield* page.expect(Locator.inside(card, button("Edit…"))).toExist();
    yield* page.expect(Locator.inside(card, button("Delete"))).toExist();
    yield* page.expect(Locator.inside(card, button("Set a target…"))).toBeAbsent();
  }),
);

it.live("collapse all folds the budget and is remembered", () =>
  Effect.gen(function* folds() {
    const { open, spending } = yield* bookWithAccount;
    const shown = button(`${spending[0]?.name} options`);
    const first = yield* open("/budget");
    yield* first.expect(shown).toExist();
    yield* first.click(view);
    yield* first.click(item("Collapse all"));
    yield* first.expect(shown).toBeAbsent();
    yield* first.expect(item("Expand all")).toExist();
    const page = yield* open("/budget");
    yield* page.expect(button(/^Usual Expenses options/u)).toExist();
    yield* page.expect(shown).toBeAbsent();
    yield* page.click(view);
    yield* page.click(item("Expand all"));
    yield* page.expect(shown).toExist();
  }),
);

it.live("on a phone, a category's sheet budgets it and To Budget follows", () =>
  Effect.gen(function* phone() {
    const { open } = yield* bookWithAccount;
    const page = yield* open("/budget", { phone: true });
    yield* page.expect(button("To Budget 1,000.00")).toExist();
    yield* page.click(button(/^Food: budgeted/u));
    const sheet = dialog("Food");
    const budgeted = Locator.inside(sheet, box("Food budgeted"));
    yield* page.type(budgeted, "250");
    yield* page.submit(budgeted);
    yield* page.expect(Locator.inside(sheet, Locator.text("250.00"))).toExist();
    yield* page.click(Locator.inside(sheet, button("Close")));
    yield* page.expect(sheet).toBeAbsent();
    yield* page.expect(button("Food: budgeted 250.00, spent 0.00, balance 250.00")).toExist();
    yield* page.expect(button("To Budget 750.00")).toExist();
  }),
);

it.live("the editor shows note templates and sends leftovers to another category", () =>
  Effect.gen(function* templates() {
    const { open, run, categories } = yield* bookWithAccount;
    const food = categories.find(({ name }) => name === "Food");
    assert(food !== undefined);
    yield* run("set_note", { id: food.id, note: "Weekly shop\n#template 50" });
    const page = yield* open("/budget");
    yield* page.click(button("Food targets"));
    const editor = dialog("Targets for Food");
    const within = (on: Locator.Locator) => Locator.inside(editor, on);
    yield* page.expect(within(Locator.text("Budget 50.00 each month"))).toExist();
    yield* page.click(within(HtmlLocator.role("radio", { name: "Moves to another category" })));
    yield* page.click(within(HtmlLocator.placeholder("Choose a category")));
    yield* page.click(option("Savings"));
    yield* page.click(within(button("Save")));
    yield* page
      .expect(within(Locator.text("At month end, send leftover money to Savings")))
      .toExist();
    const after = (yield* run("list_categories", {})).flatMap((group) => group.categories);
    assert.deepStrictEqual(
      ["Food", "Savings"].map((name) => after.find((each) => each.name === name)?.notes),
      ["Weekly shop\n#template 50\n#cleanup Savings source", "#cleanup Savings sink"],
    );
  }),
);

it.live("on a phone, a target is set from the category's sheet", () =>
  Effect.gen(function* targets() {
    const { open } = yield* bookWithAccount;
    const page = yield* open("/budget", { phone: true });
    yield* page.click(button(/^Food: budgeted/u));
    yield* page.click(Locator.inside(dialog("Food"), button("Set a target")));
    const sheet = dialog("Targets for Food");
    const within = (on: Locator.Locator) => Locator.inside(sheet, on);
    yield* page.click(within(button(/Budget the same amount/u)));
    yield* page.type(within(box("Amount")), "50");
    yield* page.click(within(button("Save")));
    yield* page.click(within(button(`Apply to ${monthName(month)} now`)));
    yield* page.expect(sheet).toBeAbsent();
    yield* page.expect(button("Food: budgeted 50.00, spent 0.00, balance 50.00")).toExist();
  }),
);
