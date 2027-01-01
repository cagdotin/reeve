import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { addDays, addMonths, currentMonth, today } from "@reeve/contract/rules";
import { newBook } from "#testing/served-app";
import type { ServedPage } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const textbox = (name: string) => HtmlLocator.role("textbox", { name });

const combobox = (name: string) => HtmlLocator.role("combobox", { name });

const pane = Locator.attr("data-slot", "pane-title");

const dates = HtmlLocator.role("list", { name: "Next dates" });

const monthsAgo = (months: number, day: number) =>
  `${addMonths(currentMonth(), -months)}-${String(day).padStart(2, "0")}`;

const bookWithAccount = Effect.gen(function* bookWithAccount() {
  const { open, run } = yield* newBook;
  const { id: account } = yield* run("create_account", { name: "Checking", balance: 500_000 });
  return { open, run, account };
});

const choose = Effect.fnUntraced(function* choose(page: ServedPage, label: string, option: string) {
  yield* page.click(combobox(label));
  yield* page.click(HtmlLocator.role("option", { name: option }));
});

it.live("charges that settled elsewhere show as charged differently", () =>
  Effect.gen(function* drifts() {
    const { account, open, run } = yield* bookWithAccount;
    for (const [months, amount] of [
      [3, -1299],
      [2, -1599],
      [1, -1599],
    ] as const) {
      yield* run("create_transaction", {
        account,
        date: monthsAgo(months, 15),
        amount,
        payee: "Netflix",
      });
    }
    yield* run("create_schedule", {
      name: "Netflix",
      payee: "Netflix",
      account,
      amount: -1299,
      amountOp: "isapprox",
      date: monthsAgo(4, 15),
      frequency: "monthly",
    });
    yield* run("create_schedule", {
      name: "Rent",
      account,
      amount: -120_000,
      amountOp: "is",
      date: addDays(today(), 3),
      frequency: "monthly",
    });
    const page = yield* open("/schedules");
    yield* page.click(button("1 charged differently"));
    yield* page.expect(button("Netflix")).toExist();
    yield* page.expect(button("Rent")).toBeAbsent();
    yield* page.expect(Locator.text(/15\.99/u)).toExist();
  }),
);

it.live("the editor reads as a sentence, previews dates and keeps what is saved", () =>
  Effect.gen(function* edits() {
    const { account, open, run } = yield* bookWithAccount;
    const saved = run("list_schedules", {}).pipe(
      Effect.map((all) =>
        all.map(({ accountId, amount, date, dateOp, name, notes, payee, postsTransaction }) => ({
          name,
          payee,
          accountId,
          amount,
          postsTransaction,
          dateOp,
          notes,
          date,
        })),
      ),
    );
    const page = yield* open("/schedules");
    yield* page.click(button("New schedule"));
    yield* page.type(textbox("Name"), "Power");
    yield* page.type(textbox("Payee"), "Wien Energie");
    yield* choose(page, "Amount type", "between");
    yield* page.type(textbox("Amount"), "90");
    yield* page.type(textbox("Amount to"), "120");
    yield* choose(page, "Account", "Checking");
    yield* page.type(HtmlLocator.label("Starting"), "2030-01-15");
    yield* page.type(textbox("Interval"), "2");
    yield* page.expect(Locator.text(/Every 2 months on the 15th/u)).toExist();
    yield* page.expect(dates).toHaveText(/Tue, Jan 15.*Fri, Mar 15/u);
    yield* page.type(textbox("Interval"), "1");
    yield* page.expect(Locator.text(/Every month on the 15th/u)).toExist();
    yield* page.expect(dates).toHaveText(/Tue, Jan 15.*Fri, Feb 15/u);
    yield* choose(page, "Weekends", "moves to the Friday before");
    yield* choose(page, "Ends", "after");
    yield* page.type(textbox("Times"), "6");
    yield* page.expect(Locator.text(/6 times/u)).toExist();
    yield* choose(page, "Date match", "on the day");
    yield* page.type(textbox("Notes"), "Meter 42");
    yield* page.click(HtmlLocator.role("checkbox", { name: /automatically/u }));
    yield* page.click(button("Create schedule"));
    yield* page.expect(pane).toBeAbsent();
    const date = {
      start: "2030-01-15",
      frequency: "monthly",
      interval: 1,
      patterns: [],
      skipWeekend: true,
      weekendSolveMode: "before",
      endMode: "after_n_occurrences",
      endOccurrences: 6,
    } as const;
    const made = {
      name: "Power",
      payee: "Wien Energie",
      accountId: account,
      amount: { op: "isbetween", value: { num1: -9000, num2: -12_000 } },
      postsTransaction: true,
      dateOp: "is",
      notes: "Meter 42",
      date,
    } as const;
    assert.deepStrictEqual(yield* saved, [made]);
    yield* page.click(button("Power"));
    yield* page.expect(combobox("Amount type")).toHaveText("between");
    yield* page.type(textbox("Amount to"), "130");
    yield* page.click(button("On specific days"));
    yield* page.click(button("Save"));
    yield* page.expect(pane).toBeAbsent();
    assert.deepStrictEqual(yield* saved, [
      {
        ...made,
        amount: { op: "isbetween", value: { num1: -9000, num2: -13_000 } },
        date: { ...date, patterns: [{ type: "day", value: 1 }] },
      },
    ]);
  }),
);

it.live("what repeats in the history becomes a schedule from its alert", () =>
  Effect.gen(function* discovers() {
    const { account, open, run } = yield* bookWithAccount;
    for (const months of [4, 3, 2, 1]) {
      yield* run("create_transaction", {
        account,
        date: monthsAgo(months, 10),
        amount: -2199,
        payee: "Adobe",
      });
    }
    const alert = Locator.text("1 repeating transaction has no schedule");
    const page = yield* open("/schedules");
    yield* page.expect(alert).toExist();
    yield* page.click(button("Review"));
    yield* page.click(button(/Make a schedule for Adobe/u));
    yield* page.expect(Locator.text(/Every month on the 10th/u)).toExist();
    yield* page.click(button("Create schedule"));
    yield* page.expect(alert).toBeAbsent();
    const made = yield* run("list_schedules", {});
    assert.deepStrictEqual(
      made.map(({ accountId, amount, payee }) => ({ accountId, payee, amount })),
      [{ accountId: account, payee: "Adobe", amount: { op: "is", value: -2199 } }],
    );
  }),
);
