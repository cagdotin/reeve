import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import type { Input } from "@reeve/contract/operations";
import { today } from "@reeve/contract/rules";
import { newBook } from "#testing/served-app";
import type { ServedPage } from "#testing/served-app";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const note = Locator.testId("scope-note");

const main = Locator.tag("main");

const shown = (text: string | RegExp) => Locator.inside(main, Locator.text(text));

const paneTitle = Locator.attr("data-slot", "pane-title");

const globe = HtmlLocator.role("img", { name: "Applies to every account" });

const ruleRow = (notes: string) =>
  Locator.make(`the row of the rule ${notes}`, (root) =>
    Locator.attr("data-quiet")
      .all(root)
      .filter((row) => Locator.text(notes).all(row).length > 0),
  );

const marked = (notes: string) => Locator.inside(ruleRow(notes), globe);

const select = (name: string) => HtmlLocator.role("checkbox", { name: `Select ${name}` });

const choose = Effect.fnUntraced(function* choose(page: ServedPage, name: string) {
  yield* page.click(button(/^Accounts shown: /u));
  yield* page.click(HtmlLocator.role("menuitemradio", { name: new RegExp(`^${name}`, "u") }));
});

const seeded = Effect.gen(function* seeded() {
  const { open, run } = yield* newBook;
  const account = (name: string, balance: number, onBudget = true) =>
    run("create_account", { name, balance, onBudget });
  const { id: checking } = yield* account("Checking", 100_000);
  const { id: savings } = yield* account("Savings", 50_000, false);
  const date = today();
  for (const [from, payee] of [
    [checking, "Grocer"],
    [savings, "Grocer"],
    [checking, "Grocer Inc"],
    [savings, "Grocer Inc"],
    [savings, "Broker"],
  ] as const) {
    yield* run("create_transaction", { account: from, date, amount: -1000, payee });
  }
  yield* run("create_payee", { name: "Nobody Yet" });
  const payees = yield* run("list_payees", {});
  const payee = (name: string) =>
    payees.find((each) => each.name === name)?.id ?? assert.fail(`no payee ${name}`);
  const schedule = { amount: -500, amountOp: "is", date } as const;
  yield* run("create_schedule", { ...schedule, name: "Rent", account: checking });
  yield* run("create_schedule", { ...schedule, name: "Fund fee", account: savings });
  yield* run("create_schedule", { ...schedule, name: "Someday" });
  const rule = (
    notes: string,
    conditionsOp: "and" | "or",
    conditions: Input<"create_rule">["conditions"],
  ) =>
    run("create_rule", {
      conditionsOp,
      conditions,
      actions: [{ op: "set", field: "notes", value: notes }],
      recategorize: false,
    });
  const onSavings = { field: "account", op: "is", value: savings } as const;
  const fromBroker = { field: "payee", op: "is", value: payee("Broker") } as const;
  yield* rule("grocer anywhere", "and", [{ field: "payee", op: "is", value: payee("Grocer") }]);
  yield* rule("savings or broker", "or", [onSavings, fromBroker]);
  yield* rule("broker on savings", "and", [onSavings, fromBroker]);
  return { open, checking };
});

it.live("under all accounts the pages add no scope note, and the menu names what it chooses", () =>
  Effect.gen(function* unscoped() {
    const { open } = yield* seeded;
    const page = yield* open("/payees");
    for (const [tab, listed] of [
      ["Payees", button("Grocer")],
      ["Rules", shown("grocer anywhere")],
      ["Schedules", shown("Rent")],
    ] as const) {
      yield* page.follow(HtmlLocator.role("link", { name: tab }));
      yield* page.expect(listed).toExist();
      yield* page.expect(button("Accounts shown: All accounts")).toExist();
      yield* page.expect(note).toBeAbsent();
    }
    yield* page.click(button(/^Accounts shown: /u));
    yield* page.expect(Locator.text("Accounts shown")).toExist();
  }),
);

it.live("payees under one account say a payee is shared, and editing counts the whole book", () =>
  Effect.gen(function* sharedPayees() {
    const { checking, open } = yield* seeded;
    const page = yield* open(`/payees?account=${checking}`);
    yield* page.expect(note).toHaveText(/^Payees with a transaction on Checking\./u);
    yield* page.expect(note).toHaveText(/changes it everywhere/u);
    yield* page.expect(button("Broker")).toBeAbsent();
    yield* page.expect(button("Nobody Yet")).toBeAbsent();
    yield* page.click(button("Grocer"));
    yield* page
      .expect(
        shown(
          "A payee is shared by every account: its name and description change on all 2 transactions that name it.",
        ),
      )
      .toExist();
    yield* page.type(HtmlLocator.role("textbox", { name: "Name" }), "grocer inc");
    yield* page.expect(shown(/Merging moves Grocer's 2 transactions on every account/u)).toExist();
    yield* page.click(button("Cancel"));
    yield* page.expect(paneTitle).toBeAbsent();
    yield* page.click(select("Grocer"));
    yield* page.click(select("Grocer Inc"));
    yield* page.click(button("Merge…"));
    const merge = HtmlLocator.role("dialog", { name: "Merge 2 payees" });
    const inc = Locator.inside(
      merge,
      HtmlLocator.role("radio", { name: /Grocer Inc\s*2 transactions/u }),
    );
    yield* page.click(inc);
    yield* page.expect(merge).toHaveText(/(?<!\d)2 transactions on every account, and any rules/u);
    yield* page.click(Locator.inside(merge, button("Cancel")));
    yield* page.click(select("Grocer"));
    yield* page.click(button("Delete…"));
    const remove = HtmlLocator.role("dialog", { name: "Delete Grocer?" });
    yield* page
      .expect(remove)
      .toHaveText(/(?<!\d)2 transactions on every account will have no payee\./u);
    yield* page.click(Locator.inside(remove, button("Cancel")));
    yield* choose(page, "All accounts");
    yield* page.click(HtmlLocator.role("combobox", { name: "Date range" }));
    yield* page.click(HtmlLocator.role("option", { name: "All time" }));
    yield* page.expect(button("Nobody Yet")).toExist();
    yield* page.expect(note).toBeAbsent();
  }),
);

it.live(
  "rules under one account mark every-account rules, an or with an account counts as one, and the editor names its reach apart from the matches shown",
  () =>
    Effect.gen(function* scopedRules() {
      const { checking, open } = yield* seeded;
      const page = yield* open(`/rules?account=${checking}`);
      const cancel = button("Cancel");
      yield* page
        .expect(note)
        .toHaveText(/^Rules that can act on Checking, by their account conditions\./u);
      yield* page.expect(marked("grocer anywhere")).toExist();
      yield* page
        .expect(Locator.text(/^2 rules for every account have matched nothing here\./u))
        .toExist();
      yield* page.click(button("Show them"));
      yield* page.expect(marked("savings or broker")).toExist();
      yield* page.expect(shown("broker on savings")).toBeAbsent();
      yield* page.click(button(/grocer anywhere/u));
      yield* page.expect(shown("Applies to every account.")).toExist();
      yield* page.expect(shown("2 existing transactions match.")).toExist();
      yield* page.expect(shown("1 of them on Checking.")).toExist();
      yield* page.click(cancel);
      yield* page.expect(paneTitle).toBeAbsent();
      yield* page.click(button(/savings or broker/u));
      yield* page
        .expect(
          shown(
            "Applies to every account: with Match any, its other conditions can match on any account.",
          ),
        )
        .toExist();
      yield* page.click(cancel);
      yield* choose(page, "All accounts");
      yield* page.click(button(/broker on savings/u));
      yield* page.expect(shown("Applies only where account is Savings.")).toExist();
      yield* page.expect(shown("1 existing transaction matches.")).toExist();
      yield* page.expect(shown(/of them on|All on/u)).toBeAbsent();
    }),
);

it.live(
  "schedules under the budget accounts say they are the open ones, and accountless ones stay findable",
  () =>
    Effect.gen(function* scopedSchedules() {
      const { open } = yield* seeded;
      const page = yield* open("/schedules?account=budgeted");
      yield* page.expect(note).toHaveText("Schedules that post to open budget accounts.");
      yield* page.expect(shown("Rent")).toExist();
      yield* page.expect(shown("Fund fee")).toBeAbsent();
      yield* page
        .expect(Locator.text(/1 schedule has no account, so only All accounts shows it\./u))
        .toExist();
      yield* page.click(button("Show all accounts"));
      yield* page.expect(shown("Someday")).toExist();
    }),
);
