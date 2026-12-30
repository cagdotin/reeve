import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { present, scratch } from "../helpers.ts";
import type { BookInput, Scratch } from "../helpers.ts";

type Row = NonNullable<BookInput<"import_transactions">["rows"]>[number];

let s: Scratch;

let checking: string;

let card: string;

const line = (row: Partial<Row> = {}): Row => ({
  date: "2026-06-01",
  amount: -1000,
  payee: "Card payment",
  importedId: "bank-2",
  ...row,
});

const intoChecking = (...rows: readonly Row[]) =>
  s.call("import_transactions", { account: checking, rows });

const amountsOn = (account: string) =>
  s
    .call("list_transactions", { account })
    .pipe(Effect.map(({ rows }) => rows.map((row) => row.amount).toSorted((a, b) => a - b)));

const idsOn = Effect.fnUntraced(function* idsOn(account: string) {
  const { rows } = yield* s.call("list_transactions", { account });
  const ids = new Set<string | null>();

  for (const { transactionId, postingId } of rows) {
    const { postings } = yield* s.call("get_transaction", { id: transactionId });
    ids.add(present(postings.find((posting) => posting.id === postingId)).importedId);
  }

  return ids;
});

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;
    card = (yield* s.call("create_account", { name: "Card" })).id;
    yield* s.call("create_rule", {
      conditions: [{ field: "imported_payee", op: "contains", value: "Card payment" }],
      actions: [{ op: "set", field: "account", value: card }],
    });
  }),
);

it.effect("adds nothing the second time, whichever account the rule put it in", () =>
  Effect.gen(function* addsNothingTheSecondTimeWhichever() {
    expect((yield* intoChecking(line())).added).toHaveLength(1);
    expect(yield* intoChecking(line())).toMatchObject({ added: [], updated: [] });
    expect(yield* amountsOn(card)).toEqual([-1000]);
    expect(yield* amountsOn(checking)).toEqual([]);
  }),
);

it.effect("adds nothing the second time without a bank id either", () =>
  Effect.gen(function* addsNothingTheSecondTimeWithout() {
    const { importedId: _importedId, ...row } = line();
    yield* intoChecking(row);
    expect((yield* intoChecking(row)).added).toEqual([]);
    expect(yield* amountsOn(card)).toEqual([-1000]);
  }),
);

it.effect("takes the line the account already has as the same one", () =>
  Effect.gen(function* takesTheLineTheAccountAlready() {
    yield* s.call("import_transactions", { account: card, rows: [line()] });
    expect(
      (yield* intoChecking(line(), line({ importedId: "bank-3", amount: -300 }))).added,
    ).toEqual([expect.any(String)]);
    expect(yield* amountsOn(card)).toEqual([-1000, -300]);
  }),
);

it.effect("keeps another line whose id the account has under another amount", () =>
  Effect.gen(function* keepsAnotherLineWhoseIdThe() {
    yield* s.call("import_transactions", { account: card, rows: [line({ amount: -700 })] });
    expect((yield* intoChecking(line())).added).toHaveLength(1);
    expect((yield* intoChecking(line())).added).toEqual([]);
    expect(yield* amountsOn(card)).toEqual([-1000, -700]);
    expect(yield* idsOn(card)).toEqual(new Set(["bank-2", null]));
  }),
);

it.effect("adds every row when it is told not to match them", () =>
  Effect.gen(function* addsEveryRowWhenItIs() {
    yield* s.call("import_transactions", { account: card, rows: [line()], reconcile: false });
    yield* s.call("import_transactions", { account: checking, rows: [line()], reconcile: false });
    expect(yield* amountsOn(card)).toEqual([-1000, -1000]);
    expect(yield* idsOn(card)).toEqual(new Set(["bank-2", null]));
  }),
);

it.effect("previews the match and writes nothing", () =>
  Effect.gen(function* previewsTheMatchAndWritesNothing() {
    const accounts = yield* s.call("list_ledger_accounts");
    const input = { account: checking, rows: [line()], dryRun: true };
    expect((yield* s.call("import_transactions", input)).rows).toMatchObject([{ status: "new" }]);
    expect(yield* s.call("list_ledger_accounts")).toEqual(accounts);
    yield* intoChecking(line());
    expect((yield* s.call("import_transactions", input)).rows).toMatchObject([
      { status: "duplicate" },
    ]);
  }),
);
