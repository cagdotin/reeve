import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import { newBook } from "#testing/served-app";
import type { ServedPage } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const select = (name: string) => HtmlLocator.role("checkbox", { name: `Select ${name}` });

const asked = (name: string) => HtmlLocator.role("dialog", { name: `Delete ${name}?` });

const range = HtmlLocator.role("combobox", { name: "Date range" });

const bookWithAccount = Effect.gen(function* bookWithAccount() {
  const { open, run } = yield* newBook;
  const { id: account } = yield* run("create_account", { name: "Checking" });
  return {
    open,
    run,
    account,
    spend: (payee: string, date = today()) =>
      run("create_transaction", { account, date, amount: -1000, payee }),
    imported: (payee: string) =>
      run("import_transactions", { account, rows: [{ date: today(), amount: -500, payee }] }),
    payees: run("list_payees", {}).pipe(
      Effect.map((all) => all.map(({ name, transactionCount }) => `${name} ${transactionCount}`)),
    ),
  };
});

const likeOne = (name: string) => {
  const group = HtmlLocator.role("region", { name: `Payees like ${name}` });
  return {
    group,
    into: Locator.inside(group, HtmlLocator.role("combobox", { name: "Merge into" })),
    press: (action: string) => Locator.inside(group, button(action)),
  };
};

const showAllTime = Effect.fnUntraced(function* showAllTime(page: ServedPage) {
  yield* page.click(range);
  yield* page.click(HtmlLocator.role("option", { name: "All time" }));
});

it.live("the page starts on recent payees and loads earlier ones a month at a time", () =>
  Effect.gen(function* loads() {
    const { open, spend } = yield* bookWithAccount;
    yield* spend("Corner Grocer");
    yield* spend("Old Bakery", `${addMonths(currentMonth(), -3)}-15`);
    const page = yield* open("/payees");
    const more = button("Load one more month");
    yield* page.expect(select("Corner Grocer")).toExist();
    yield* page.expect(select("Old Bakery")).toBeAbsent();
    yield* page.expect(Locator.text("1 of 2")).toExist();
    for (const months of [2, 3]) {
      yield* page.click(more);
      yield* page.expect(range).toHaveText(`Last ${months} months`);
    }
    if (Number(today().slice(8)) > 15) {
      yield* page.click(more);
    }
    yield* page.expect(select("Old Bakery")).toExist();
    yield* page.expect(Locator.text("2 of 2")).toExist();
    yield* page.expect(more).toBeAbsent();
  }),
);

it.live(
  "a check is a page alert that lists its payees of all time, and a second click clears it",
  () =>
    Effect.gen(function* checks() {
      const { open, run, spend } = yield* bookWithAccount;
      const check = button("1 never used");
      yield* spend("Lidl");
      const before = yield* open("/payees");
      yield* before.expect(select("Lidl")).toExist();
      yield* before.expect(Locator.attr("data-variant")).toBeAbsent();
      for (const gone of ["Summary", "Top payees", "Changes"]) {
        yield* before.expect(HtmlLocator.role("region", { name: gone })).toBeAbsent();
      }
      yield* run("create_payee", { name: "Never Bought" });
      const page = yield* open("/payees");
      yield* page.expect(select("Never Bought")).toBeAbsent();
      yield* page.click(check);
      yield* page.expect(select("Never Bought")).toExist();
      yield* page.expect(select("Lidl")).toBeAbsent();
      yield* page.expect(range).toHaveText("All time");
      yield* page.expect(button("Remove the Use, all time filter")).toExist();
      yield* page.click(check);
      yield* page.expect(select("Lidl")).toExist();
    }),
);

it.live("a payee gets a description, and renaming it onto another merges the two", () =>
  Effect.gen(function* describes() {
    const { open, payees, run } = yield* bookWithAccount;
    yield* run("create_payee", { name: "Billa" });
    yield* run("create_payee", { name: "Bila" });
    const page = yield* open("/payees");
    yield* showAllTime(page);
    yield* page.click(button("Bila"));
    yield* page.type(HtmlLocator.label("Description"), "Typo of the supermarket");
    yield* page.click(button("Save"));
    const described = Locator.text("Typo of the supermarket");
    yield* page.expect(described).toExist();
    yield* page.click(button("Bila"));
    yield* page.type(HtmlLocator.role("textbox", { name: "Name" }), "billa");
    yield* page.click(button("Merge into Billa"));
    yield* page.expect(button("Bila")).toBeAbsent();
    yield* page.expect(described).toExist();
    assert.deepStrictEqual(yield* payees, ["Billa 0"]);
  }),
);

it.live(
  "the selection drops payees a search hides, and merging it asks which to keep and whether imports follow",
  () =>
    Effect.gen(function* merges() {
      const { imported, open, payees, run } = yield* bookWithAccount;
      yield* run("create_payee", { name: "Alpha" });
      yield* run("create_payee", { name: "Beta" });
      const page = yield* open("/payees");
      const search = HtmlLocator.label("Search payees");
      yield* showAllTime(page);
      yield* page.click(select("Alpha"));
      yield* page.click(select("Beta"));
      yield* page.expect(Locator.text("2 selected")).toExist();
      yield* page.type(search, "Alpha");
      yield* page.expect(Locator.text("1 selected")).toExist();
      yield* page.type(search, "");
      yield* page.click(button("Merge…"));
      const dialog = HtmlLocator.role("dialog", { name: "Merge 2 payees" });
      yield* page.click(Locator.inside(dialog, HtmlLocator.role("radio", { name: /Beta/u })));
      yield* page.click(Locator.inside(dialog, HtmlLocator.label("Send later imports to Beta")));
      yield* page.click(Locator.inside(dialog, button("Merge")));
      yield* page.expect(button("Alpha")).toBeAbsent();
      yield* page.expect(button("Beta")).toExist();
      yield* imported("Alpha");
      assert.deepStrictEqual(yield* payees, ["Alpha 1", "Beta 0"]);
      assert.lengthOf(yield* run("list_rules", {}), 0);
      const again = yield* open("/payees");
      yield* showAllTime(again);
      yield* again.click(select("Alpha"));
      yield* again.click(select("Beta"));
      yield* again.click(button("Merge…"));
      yield* again.click(Locator.inside(dialog, button("Merge")));
      assert.lengthOf(yield* run("list_rules", {}), 1);
    }),
);

it.live("deleting a payee says what it does to its rules, and a schedule blocks it", () =>
  Effect.gen(function* deletes() {
    const { account, open, run } = yield* bookWithAccount;
    yield* run("create_schedule", {
      name: "Rent",
      payee: "Landlord",
      account,
      amount: -1000,
      date: today(),
    });
    const lidl = yield* run("create_payee", { name: "Lidl" });
    yield* run("create_rule", {
      stage: "default",
      conditionsOp: "and",
      conditions: [{ op: "is", field: "payee", value: lidl.id }],
      actions: [{ op: "set", field: "notes", value: "shop" }],
    });
    const page = yield* open("/payees");
    yield* showAllTime(page);
    const ask = Effect.fnUntraced(function* ask(name: string) {
      yield* page.click(button(`${name} options`));
      yield* page.click(HtmlLocator.role("menuitem", { name: "Delete…" }));
    });
    yield* ask("Landlord");
    yield* page.expect(asked("Landlord")).toHaveText(/used by a schedule/u);
    yield* page.expect(Locator.inside(asked("Landlord"), button("Delete"))).toBeDisabled();
    yield* page.click(Locator.inside(asked("Landlord"), button("Cancel")));
    yield* ask("Lidl");
    yield* page.expect(asked("Lidl")).toHaveText(/1 rule naming it/u);
    yield* page.click(Locator.inside(asked("Lidl"), button("Delete")));
    yield* page.expect(button("Lidl")).toBeAbsent();
  }),
);

it.live(
  "payees that look like one merge in one click or stay apart, and later imports follow",
  () =>
    Effect.gen(function* reviews() {
      const { imported, open, payees, spend } = yield* bookWithAccount;
      yield* Effect.forEach(["Spar", "Spar", "Spar Dankt", "Trafik", "Trafik Otto"], (name) =>
        spend(name),
      );
      const page = yield* open("/payees");
      yield* page.click(button("Review"));
      const spar = likeOne("Spar");
      yield* page.click(spar.press("Merge into Spar"));
      yield* page.expect(spar.group).toBeAbsent();
      const apart = HtmlLocator.role("region", { name: /^Payees like Trafik/u });
      yield* page.click(Locator.inside(apart, button("Keep apart")));
      yield* page.expect(Locator.text("Nothing left to review.")).toExist();
      yield* page.click(button("Done"));
      yield* page.expect(button("Review")).toBeAbsent();
      yield* imported("Spar Dankt");
      assert.deepStrictEqual(yield* payees, ["Spar 4", "Trafik 1", "Trafik Otto 1"]);
    }),
);

it.live("payees that look like one merge under a new name, and a later import follows", () =>
  Effect.gen(function* renames() {
    const { imported, open, payees, spend } = yield* bookWithAccount;
    yield* Effect.forEach(
      ["Mcdonalds194", "Mcdonalds194", "Mcdonalds107", "Mcdonalds 14"],
      (name) => spend(name),
    );
    const page = yield* open("/payees");
    yield* page.click(button("Review"));
    const { group, into, press } = likeOne("Mcdonalds194");
    yield* page.focus(into);
    yield* page.type(into, "McDonald's");
    yield* page.blur(into);
    yield* page.expect(group).toHaveText(/Mcdonalds194 is renamed McDonald's\./u);
    yield* page.click(press("Merge into McDonald's"));
    yield* page.expect(Locator.text("Nothing left to review.")).toExist();
    yield* imported("Mcdonalds107");
    assert.deepStrictEqual(yield* payees, ["McDonald's 5"]);
  }),
);

it.live(
  "payees that look like one join a payee picked from the book, and a later import follows",
  () =>
    Effect.gen(function* joins() {
      const { imported, open, payees, spend } = yield* bookWithAccount;
      const names = ["Trafik Lena", "Trafik Lena", "Trafik Otto", "Trafik", "Tabak Trafik Mila"];
      for (const name of names) {
        yield* spend(name);
      }
      const page = yield* open("/payees");
      yield* page.click(button("Review"));
      const { group, into, press } = likeOne("Trafik Lena");
      yield* page.type(into, "Tabak");
      yield* page.click(HtmlLocator.role("option", { name: "Tabak Trafik Mila" }));
      yield* page
        .expect(group)
        .toHaveText(/All of them join Tabak Trafik Mila, a payee you already have\./u);
      yield* page.click(press("Merge into Tabak Trafik Mila"));
      yield* page.expect(group).toBeAbsent();
      yield* imported("Trafik Otto");
      assert.deepStrictEqual(yield* payees, ["Tabak Trafik Mila 6"]);
    }),
);
