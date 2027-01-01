import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { addMonths, currentMonth, firstDay } from "@reeve/contract/rules";
import { newBook } from "#testing/served-app";
import type { ServedPage } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const heading = (name: string) => HtmlLocator.role("heading", { level: 1, name });

const line = (number: number) =>
  HtmlLocator.role("row", { name: new RegExp(`^Line ${number}`, "u") });

const dialogField = Locator.inside(
  HtmlLocator.role("dialog"),
  HtmlLocator.role("textbox", { name: "Name" }),
);

const pick = Effect.fnUntraced(function* pick(page: ServedPage, label: string, option: string) {
  yield* page.click(HtmlLocator.role("combobox", { name: label }));
  yield* page.click(HtmlLocator.role("option", { name: option }));
});

const bookWithGroceries = Effect.gen(function* bookWithGroceries() {
  const { open, run } = yield* newBook;
  const groups = yield* run("list_categories", {});
  const groupId = groups.find((each) => !each.isIncome)?.id ?? assert.fail("no expense group");
  const category = (name: string) => run("create_category", { name, groupId, before: null });
  const { id: food } = yield* category("Groceries");
  return { open, run, category, food };
});

const seeded = Effect.gen(function* seeded() {
  const { open, run, category, food } = yield* bookWithGroceries;
  const month = currentMonth();
  const rent = yield* category("Lease");
  const checking = yield* run("create_account", {
    name: "Checking",
    balance: 100_000,
    date: firstDay(addMonths(month, -2)),
  });
  const card = yield* run("create_account", { name: "Card", balance: 0 });
  for (const date of [firstDay(month), firstDay(addMonths(month, -1))]) {
    for (const [account, of, payee, amount] of [
      [checking.id, rent.id, "Landlord", -40_000],
      [checking.id, food, "Market", -5000],
      [card.id, food, "Bakery", -1500],
    ] as const) {
      yield* run("create_transaction", { account, category: of, payee, amount, date });
    }
  }
  return { open, run };
});

it.live("filters narrow a report together or apart, and come off again", () =>
  Effect.gen(function* filters() {
    const { open } = yield* seeded;
    const page = yield* open("/reports/cash-flow");
    const expenses = (amount: string) => page.expect(Locator.text(amount)).toExist();
    const add = Effect.fnUntraced(function* add(value: string, field?: string) {
      yield* page.click(button("Filter"));
      if (field !== undefined) {
        yield* pick(page, "Field", field);
      }
      yield* pick(page, "Value", value);
      yield* page.click(button("Apply"));
    });
    yield* expenses("-930.00");
    yield* add("Groceries");
    yield* expenses("-130.00");
    yield* add("Checking", "Account");
    yield* expenses("-100.00");
    yield* pick(page, "Match", "Any of");
    yield* expenses("-930.00");
    const remove = button("Remove filter");
    yield* page.expect(remove).toHaveCount(2);
    yield* page.click(Locator.make("the last Remove filter", (root) => remove.all(root).slice(-1)));
    yield* expenses("-130.00");
    yield* page.expect(remove).toHaveCount(1);
  }),
);

it.live("a report is saved under a name, renamed, changed and reverted", () =>
  Effect.gen(function* saves() {
    const { open, run } = yield* seeded;
    const page = yield* open("/reports/cash-flow");
    const save = button("Save report");
    const enter = Effect.fnUntraced(function* enter(name: string) {
      yield* page.type(dialogField, name);
      yield* page.submit(dialogField);
    });
    const stored = run("list_saved_reports", {}).pipe(Effect.map((all) => all.map((r) => r.name)));
    yield* page.click(button("Hide balance"));
    yield* page.click(button("Save as new report"));
    yield* enter("My flow");
    yield* page.expect(heading("My flow")).toExist();
    yield* page.expect(save).toBeDisabled();
    yield* page.click(button("Rename"));
    yield* enter("Our flow");
    yield* page.expect(heading("Our flow")).toExist();
    yield* page.expect(save).toBeEnabled();
    yield* page.click(save);
    assert.deepStrictEqual(yield* stored, ["Our flow"]);
    yield* page.expect(save).toBeDisabled();
    yield* page.click(button("Show balance"));
    yield* page.expect(button("Hide balance")).toExist();
    yield* page.expect(save).toBeEnabled();
    yield* page.click(button("More ways to save"));
    yield* page.click(HtmlLocator.role("menuitem", { name: /^Revert/u }));
    yield* page.expect(button("Show balance")).toExist();
    yield* page.expect(save).toBeDisabled();
  }),
);

it.live("a forecast compares two lines, each with its own accounts", () =>
  Effect.gen(function* compares() {
    const { open } = yield* seeded;
    const page = yield* open("/reports/balance-forecast");
    const removes = button(/^Remove line/u);
    const count = Effect.fnUntraced(function* count(number: number, account: string) {
      yield* page.click(HtmlLocator.role("combobox", { name: `Line ${number} accounts` }));
      yield* page.click(HtmlLocator.role("option", { name: account }));
      yield* page.press("Escape");
    });
    yield* page.click(button("Compare lines"));
    yield* page.expect(removes).toHaveCount(1);
    yield* page.click(button("Add line"));
    yield* page.expect(removes).toHaveCount(2);
    yield* page.expect(line(2)).toExist();
    yield* count(1, "Checking");
    yield* count(2, "Card");
    yield* page.expect(line(1)).toHaveText(/^Line 1100\.00/u);
    yield* page.expect(line(2)).toHaveText(/^Line 2-30\.00/u);
  }),
);

it.live("a tag is made, renamed and deleted", () =>
  Effect.gen(function* tags() {
    const { open, run } = yield* newBook;
    yield* run("create_tag", { tag: "home" });
    const page = yield* open("/reports/tags");
    const name = dialogField;
    const stored = run("list_tags", {}).pipe(Effect.map((all) => all.map((each) => each.tag)));
    yield* page.click(button("New tag"));
    yield* page.type(name, "#trip");
    yield* page.submit(name);
    yield* page.click(button(/#trip/u));
    yield* page.type(name, "travel");
    yield* page.expect(Locator.text("Notes that use #trip will say #travel.")).toExist();
    yield* page.click(button("Save"));
    yield* page.expect(button(/#travel/u)).toExist();
    assert.sameMembers(yield* stored, ["home", "travel"]);
    yield* page.click(HtmlLocator.role("checkbox", { name: "Select #travel" }));
    yield* page.click(button(/^Delete/u));
    yield* page.expect(button(/#travel/u)).toBeAbsent();
    assert.deepStrictEqual(yield* stored, ["home"]);
  }),
);

it.live("a formula works out a query of its own", () =>
  Effect.gen(function* formulas() {
    const { open, run, food } = yield* bookWithGroceries;
    const { id: account } = yield* run("create_account", { name: "Checking", balance: 100_000 });
    yield* run("create_transaction", {
      account,
      category: food,
      payee: "Market",
      amount: -5000,
      date: firstDay(currentMonth()),
    });
    const page = yield* open("/reports/formula");
    const add = Effect.fnUntraced(function* add(name: string) {
      const field = HtmlLocator.role("textbox", { name: "Query name" });
      yield* page.type(field, name);
      yield* page.click(button("Add query"));
    });
    const named = Locator.text('QUERY("spent")');
    yield* add("food");
    yield* page.click(button("Condition"));
    yield* pick(page, "Value", "Groceries");
    yield* page.click(button("Apply"));
    yield* add("spent");
    yield* page.expect(named).toExist();
    const formula = HtmlLocator.role("textbox", { name: "Formula" });
    yield* page.type(formula, "");
    yield* page.type(formula, '=QUERY("spent")*2');
    yield* page.expect(Locator.inside(Locator.tag("main"), Locator.text("1,900"))).toExist();
    yield* page.click(button("Delete query spent"));
    yield* page.expect(named).toBeAbsent();
  }),
);
