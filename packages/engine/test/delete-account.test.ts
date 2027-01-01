import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

let account: string;

const accounts = () => s.call("list_accounts", { closed: true });

const namedBy = Effect.fnUntraced(function* namedBy() {
  return (yield* s.fails("delete_account", { id: account })).message;
});

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    yield* s.call("create_account", { name: "First" });
    account = (yield* s.call("create_account", { name: "Spare" })).id;
    yield* s.call("create_account", { name: "Last" });
  }),
);

it.effect("deletes an empty account, and one undo brings it back with its note and place", () =>
  Effect.gen(function* deletesAndUndoes() {
    yield* s.call("set_note", { id: account, note: "made by mistake" });
    const before = yield* accounts();
    expect(before.map(({ empty }) => empty)).toEqual([true, true, true]);

    expect(yield* s.call("delete_account", { id: account })).toEqual({ deleted: account });
    expect((yield* accounts()).map(({ name }) => name)).toEqual(["First", "Last"]);

    yield* s.call("undo");
    expect(yield* accounts()).toEqual(before);
    yield* s.call("redo");
    expect((yield* accounts()).map(({ name }) => name)).toEqual(["First", "Last"]);
    yield* s.call("undo");
    expect(yield* accounts()).toEqual(before);
  }),
);

it.effect("deletes a closed account, which comes back closed", () =>
  Effect.gen(function* deletesAClosedAccount() {
    yield* s.call("close_account", { id: account });
    const before = yield* accounts();
    yield* s.call("delete_account", { id: account });
    yield* s.call("undo");
    expect(yield* accounts()).toEqual(before);
  }),
);

it.effect("refuses an account with transactions, even at a balance of 0", () =>
  Effect.gen(function* refusesAUsedAccount() {
    for (const amount of [500, -500]) {
      yield* s.call("create_transaction", { account, date: today(), amount });
    }
    const used = present((yield* accounts()).find(({ id }) => id === account));
    expect(used).toMatchObject({ balance: 0, empty: false });
    expect(yield* namedBy()).toBe(
      "Spare has transactions, so it cannot be deleted: close it with close_account",
    );
    expect(yield* accounts()).toHaveLength(3);
  }),
);

it.effect("refuses an account that a schedule or a rule names", () =>
  Effect.gen(function* refusesWhatRulesName() {
    const schedule = yield* s.call("create_schedule", {
      name: "Rent",
      account,
      amount: -100,
      date: today(),
    });
    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "oneOf", field: "account", value: [account] }],
      actions: [{ op: "set", field: "notes", value: "seen" }],
    });
    expect(yield* namedBy()).toBe(
      'Spare cannot be deleted while it is named by the schedule "Rent" and a rule: change or delete those first',
    );
    yield* s.call("delete_schedule", { id: schedule.id });
    yield* s.call("delete_rules", { ids: [rule.id] });
    yield* s.call("create_rule", {
      conditions: [{ op: "is", field: "imported_payee", value: "x" }],
      actions: [{ op: "set", field: "transfer_account", value: account }],
    });
    expect(yield* namedBy()).toContain("named by a rule:");
  }),
);

it.effect("refuses an account that a saved report or a dashboard widget names", () =>
  Effect.gen(function* refusesWhatReportsName() {
    const report = yield* s.call("create_custom_report", {
      name: "Fees",
      conditions: [{ op: "is", field: "account", value: account }],
    });
    const page = yield* s.call("create_dashboard_page", { name: "Money" });
    const widget = yield* s.call("add_widget", {
      pageId: page.id,
      type: "net-worth-card",
      config: {
        version: 1,
        title: null,
        presentation: {},
        scope: { accounts: { mode: "fixed", value: { mode: "selected", ids: [account] } } },
      },
    });
    expect(yield* namedBy()).toContain(
      'named by the saved report "Fees" and a widget on the dashboard "Money":',
    );
    yield* s.call("delete_custom_report", { id: report.id });
    yield* s.call("remove_widget", { id: widget.id });
    yield* s.call("delete_account", { id: account });
  }),
);

it.effect("takes only asset and liability accounts", () =>
  Effect.gen(function* takesOnlyBalanceAccounts() {
    const category = present(
      (yield* s.call("list_ledger_accounts")).find(({ type }) => type === "expense"),
    );
    expect((yield* s.fails("delete_account", { id: category.id })).message).toContain(
      "is not an asset or liability account",
    );
    expect((yield* s.fails("delete_account", { id: "nope" }))._tag).toBe("NotFound");
  }),
);
