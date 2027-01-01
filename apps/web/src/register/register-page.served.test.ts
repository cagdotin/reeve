import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { addDays, addMonths, currentMonth, today } from "@reeve/contract/rules";
import { monthLabel } from "#components/months";
import { newBook } from "#testing/served-app";
import type { ServedPage } from "#testing/served-app";

const button = (name: string) => HtmlLocator.role("button", { name });

const filters = Locator.testId("register-filters");

const filtered = (name: string) => Locator.inside(filters, button(name));

const selectAll = Locator.inside(filters, HtmlLocator.role("checkbox", { name: "Select all" }));

const selected = (count: number) => Locator.text(`${count} selected`);

const category = HtmlLocator.role("combobox", { name: "Category" });

const save = button("Save");

const paneTitle = Locator.attr("data-slot", "pane-title");

const rowOf = (payee: string) =>
  Locator.make(`row of ${payee}`, (root) =>
    Locator.className("group/row")
      .all(root)
      .filter((row) => button(payee).all(row).length > 0),
  );

const pickCategory = Effect.fnUntraced(function* pickCategory(page: ServedPage, name: string) {
  yield* page.type(category, name);
  yield* page.click(HtmlLocator.role("option", { name }));
});

it.live("a starting balance takes a new amount and stays a starting balance", () =>
  Effect.gen(function* opening() {
    const { open, run } = yield* newBook;
    const { id } = yield* run("create_account", { name: "Checking", balance: 100_000 });
    const { rows } = yield* run("list_transactions", { account: id });
    const page = yield* open(`/accounts/${id}`);
    const balances = HtmlLocator.label("Balances");
    yield* page.expect(button("Accounts shown: Checking")).toExist();
    yield* page.expect(balances).toHaveText(/^Balance1,000\.00Cleared/u);
    yield* page.click(button("Opening Balances"));
    yield* page.type(HtmlLocator.role("textbox", { name: "Deposit" }), "1,250.00");
    yield* page.click(button("Save"));
    yield* page.expect(balances).toHaveText(/^Balance1,250\.00Cleared/u);
    yield* page.expect(button("Opening Balances")).toExist();
    const { postings } = yield* run("get_transaction", { id: rows[0]?.transactionId ?? "" });
    const ledger = yield* run("list_ledger_accounts", {});
    assert.deepStrictEqual(
      postings.map(({ accountId }) => accountId),
      [id, ledger.find(({ system }) => system === "opening")?.id],
    );
  }),
);

it.live("a month's checkbox selects every transaction in it", () =>
  Effect.gen(function* months() {
    const { open, run } = yield* newBook;
    const month = currentMonth();
    const last = addMonths(month, -1);
    const { id: account } = yield* run("create_account", {
      name: "Checking",
      balance: 100_000,
      date: `${addMonths(month, -3)}-01`,
    });
    for (const [date, payee] of [
      [`${month}-01`, "Now Shop"],
      [`${last}-03`, "Then Shop"],
      [`${last}-04`, "Then Cafe"],
    ] as const) {
      yield* run("create_transaction", { account, date, amount: -1000, payee });
    }
    const page = yield* open(`/accounts/${account}`);
    const all = HtmlLocator.role("checkbox", { name: `Select ${monthLabel(last)}` });
    yield* page.expect(button("Then Shop")).toExist();
    yield* page.click(all);
    yield* page.expect(selected(2)).toExist();
    yield* page.click(all);
    yield* page.expect(selected(2)).toBeAbsent();
  }),
);

it.live("a missed schedule is a page alert that opens Schedules in the same scope", () =>
  Effect.gen(function* missed() {
    const { open, run } = yield* newBook;
    const { id: account } = yield* run("create_account", { name: "Checking", balance: 100_000 });
    yield* run("create_schedule", {
      name: "Rent",
      account,
      amount: -50_000,
      amountOp: "is",
      date: addDays(today(), -4),
      dateOp: "is",
      payee: "Landlord",
    });
    const page = yield* open(`/accounts/${account}`);
    yield* page
      .expect(Locator.inside(HtmlLocator.role("status"), Locator.text("1 missed schedule")))
      .toExist();
    yield* page.follow(HtmlLocator.role("link", { name: "Open Schedules" }));
    assert.strictEqual(page.url(), `/schedules?account=${account}`);
    yield* page.expect(button("Rent")).toExist();
  }),
);

it.live("a closed account takes no new transactions, and an unknown one says so", () =>
  Effect.gen(function* closed() {
    const { open, run } = yield* newBook;
    const { id: checking } = yield* run("create_account", { name: "Checking" });
    const { id } = yield* run("create_account", { name: "Old", balance: 1000 });
    yield* run("close_account", { id, transferAccount: checking });
    const page = yield* open(`/accounts/${id}`);
    yield* page
      .expect(Locator.inside(HtmlLocator.label("Balances"), Locator.text("Closed")))
      .toExist();
    yield* page.expect(button("Account actions")).toBeEnabled();
    yield* page.expect(button("Add transaction")).toBeAbsent();
    yield* page.expect(Locator.inside(filters, Locator.text("Balance"))).toExist();
    const unknown = yield* open("/accounts/nope");
    yield* unknown.expect(Locator.text("No such account.")).toExist();
  }),
);

it.live("categorizing covers rows a month has hidden and rows of other accounts, in one undo", () =>
  Effect.gen(function* covers() {
    const { open, run } = yield* newBook;
    const month = currentMonth();
    const last = addMonths(month, -1);
    const account = (name: string) =>
      run("create_account", { name, balance: 100_000, date: `${last}-01` });
    const one = yield* account("One");
    const two = yield* account("Two");
    const groups = yield* run("list_categories", {});
    const food = groups.find(({ isIncome }) => !isIncome)?.categories[0]?.name ?? "";
    for (const [{ id }, date, payee] of [
      [one, `${month}-01`, "Now Shop"],
      [one, `${last}-05`, "Then Shop"],
      [two, `${last}-06`, "Other Shop"],
    ] as const) {
      yield* run("create_transaction", { account: id, date, amount: -1000, payee });
    }
    const waiting = run("list_transactions", { uncategorized: true }).pipe(
      Effect.map(({ total }) => total),
    );
    const page = yield* open("/accounts/uncategorized");
    yield* page.expect(button("Now Shop")).toExist();
    yield* page.click(selectAll);
    yield* page.expect(selected(3)).toExist();
    yield* page.click(button(monthLabel(month)));
    yield* page.expect(button("Then Shop")).toBeAbsent();
    yield* page.expect(selected(3)).toExist();
    yield* page.click(filtered("Categorize"));
    yield* page.click(category);
    yield* page.click(HtmlLocator.role("option", { name: food }));
    yield* page.click(save);
    yield* page.expect(button("Now Shop")).toBeAbsent();
    assert.strictEqual(yield* waiting, 0);
    yield* run("undo", {});
    assert.strictEqual(yield* waiting, 3);
  }),
);

it.live(
  "a category set in the pane on a selected row goes on every selected row, in one undo",
  () =>
    Effect.gen(function* every() {
      const { open, run } = yield* newBook;
      const { id: account } = yield* run("create_account", { name: "Checking", balance: 100_000 });
      const payees = ["A Shop", "B Shop", "C Shop"];
      for (const payee of payees) {
        yield* run("create_transaction", { account, date: today(), amount: -1000, payee });
      }
      const categories = run("list_transactions", { account }).pipe(
        Effect.map(({ rows }) =>
          rows
            .filter((row) => payees.includes(row.payee ?? ""))
            .map(({ counterpart }) => (counterpart.kind === "category" ? counterpart.name : null)),
        ),
      );
      const page = yield* open(`/accounts/${account}`);
      for (const payee of payees) {
        yield* page.click(
          Locator.inside(rowOf(payee), HtmlLocator.role("checkbox", { name: "Select" })),
        );
      }
      yield* page.expect(selected(3)).toExist();
      yield* page.click(Locator.inside(rowOf("B Shop"), button("Categorize")));
      yield* pickCategory(page, "Food");
      yield* page.click(save);
      yield* page.expect(paneTitle).toBeAbsent();
      yield* page.expect(button("Food")).toHaveCount(3);
      assert.deepStrictEqual(yield* categories, ["Food", "Food", "Food"]);
      yield* run("undo", {});
      assert.deepStrictEqual(yield* categories, [null, null, null]);
    }),
);

it.live("a bulk category the server refuses keeps the pane open and says why", () =>
  Effect.gen(function* refused() {
    const { open, run } = yield* newBook;
    const { id: checking } = yield* run("create_account", { name: "Checking", balance: 100_000 });
    const { id: account } = yield* run("create_account", { name: "Savings", onBudget: false });
    const date = today();
    yield* run("create_transaction", { account, date, amount: -1000, payee: "Corner Shop" });
    yield* run("create_transaction", { account, date, amount: 2000, transferAccount: checking });
    const page = yield* open(`/accounts/${account}`);
    yield* page.expect(button("Corner Shop")).toExist();
    yield* page.click(selectAll);
    yield* page.click(filtered("Categorize"));
    yield* pickCategory(page, "Food");
    yield* page.click(save);
    yield* page
      .expect(HtmlLocator.role("alert"))
      .toHaveText(/Name the category from the budget account's side/u);
    yield* page.expect(paneTitle).toHaveText("Categorize 2 transactions");
    yield* page.expect(save).toBeEnabled();
    yield* page.expect(Locator.inside(filters, selected(2))).toExist();
    const { rows } = yield* run("list_transactions", { account });
    assert.strictEqual(
      rows.find(({ payee }) => payee === "Corner Shop")?.counterpart.kind,
      "uncategorized",
    );
  }),
);

it.live(
  "only an empty account offers to be deleted, and deleting it leaves for every account",
  () =>
    Effect.gen(function* deletes() {
      const { open, run } = yield* newBook;
      const { id: used } = yield* run("create_account", { name: "Checking", balance: 1000 });
      const { id } = yield* run("create_account", { name: "Spare" });
      const deletion = HtmlLocator.role("menuitem", { name: "Delete account…" });
      const kept = yield* open(`/accounts/${used}`);
      yield* kept.click(button("Account actions"));
      yield* kept.expect(HtmlLocator.role("menuitem", { name: "Close account…" })).toExist();
      yield* kept.expect(deletion).toBeAbsent();
      const page = yield* open(`/accounts/${id}`);
      yield* page.click(button("Account actions"));
      yield* page.click(deletion);
      yield* page.expect(HtmlLocator.role("dialog", { name: "Delete Spare?" })).toExist();
      yield* page.click(button("Delete account"));
      yield* page.expect(button("Accounts shown: All accounts")).toExist();
      const accounts = yield* run("list_accounts", {});
      assert.deepStrictEqual(
        accounts.map(({ name }) => name),
        ["Checking"],
      );
    }),
);

it.live("a refused delete says why and keeps the dialog open", () =>
  Effect.gen(function* refused() {
    const { open, run } = yield* newBook;
    const { id } = yield* run("create_account", { name: "Spare" });
    yield* run("create_rule", {
      conditions: [{ op: "is", field: "account", value: id }],
      actions: [{ op: "set", field: "notes", value: "seen" }],
    });
    const page = yield* open(`/accounts/${id}`);
    const dialog = HtmlLocator.role("dialog", { name: "Delete Spare?" });
    yield* page.click(button("Account actions"));
    yield* page.click(HtmlLocator.role("menuitem", { name: "Delete account…" }));
    yield* page.expect(Locator.inside(dialog, Locator.text(/link the bank again/u))).toExist();
    yield* page.click(button("Delete account"));
    yield* page.expect(Locator.text(/cannot be deleted while it is named by a rule/u)).toExist();
    yield* page.expect(dialog).toExist();
    assert.lengthOf(yield* run("list_accounts", {}), 1);
  }),
);
