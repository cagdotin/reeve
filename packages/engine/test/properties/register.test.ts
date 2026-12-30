import { Effect } from "effect";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runsOr, SEED } from "./budget.ts";
import { freezeOnlyDate, isRefusal, openWorld, thawClock } from "./world.ts";
import type { World } from "./world.ts";
import { checkProperty, present } from "../helpers.ts";
import type { Output } from "../helpers.ts";

const NEVER = 3_600_000;

type Row = Output<"list_transactions">["rows"][number];

type Transaction = Output<"get_transaction">;

const DAY = "2026-06-10";

const assertion = { numRuns: runsOr(20), seed: SEED, includeErrorInReport: true };

const amount = fc.integer({ min: -500_000, max: 500_000 }).filter((each) => each !== 0);

const memo = fc.option(fc.constantFrom("deposit", "half", "ünï"), { nil: null });

const pick = fc.nat({ max: 99 });

const line = fc.record({
  to: fc.oneof(
    fc.record({ kind: fc.constant("category" as const), index: pick }),
    fc.record({ kind: fc.constant("uncategorized" as const) }),
    fc.record({ kind: fc.constant("transfer" as const), index: pick }),
  ),
  amount,
  memo,
});

type Line = typeof line extends fc.Arbitrary<infer A> ? A : never;

const journalLeg = fc.record({
  on: fc.oneof(
    fc.record({ kind: fc.constant("account" as const), index: pick }),
    fc.record({ kind: fc.constant("category" as const), index: pick }),
    fc.constant({ kind: "opening" as const }),
    fc.constant({ kind: "uncategorized" as const }),
  ),
  amount,
  memo,
  category: fc.option(pick, { nil: null, freq: 4 }),
});

type Leg = typeof journalLeg extends fc.Arbitrary<infer A> ? A : never;

const drawings = fc.oneof(
  fc.record({ kind: fc.constant("single" as const), line }),
  fc.record({
    kind: fc.constant("split" as const),
    lines: fc.array(line, { minLength: 1, maxLength: 4 }),
  }),
  fc.record({
    kind: fc.constant("journal" as const),
    legs: fc.array(journalLeg, { minLength: 1, maxLength: 3 }),
    closingAccount: pick,
  }),
  fc.record({ kind: fc.constant("opening" as const), amount }),
);

const entry = fc.record({
  drawing: drawings,
  account: pick,
  transferCategory: fc.option(pick, { nil: null }),
  cleared: fc.boolean(),
  reconcile: fc.boolean(),
  otherAmount: amount,
});

type Entry = typeof entry extends fc.Arbitrary<infer A> ? A : never;

interface Book {
  readonly world: World;
  readonly accounts: readonly { readonly id: string; readonly onBudget: boolean }[];
  readonly categories: readonly string[];
  readonly opening: string;
  readonly uncategorized: string;
}

const openBook = Effect.fnUntraced(function* openBook() {
  const world = yield* openWorld;
  const accounts = [];

  for (const [name, onBudget, type] of [
    ["Checking", true, "asset"],
    ["Card", true, "liability"],
    ["Savings", false, "asset"],
    ["Brokerage", false, "asset"],
  ] as const) {
    const { id } = yield* world.call("create_account", { name, onBudget, type });
    accounts.push({ id, onBudget });
  }

  const groups = yield* world.call("list_categories");

  const theBookMakesItsSystemAccountsWhenFirstNeeded = world.call("create_account", {
    name: "Old",
    balance: 1,
    date: DAY,
  });

  yield* theBookMakesItsSystemAccountsWhenFirstNeeded;
  yield* world.call("create_transaction", {
    date: DAY,
    account: present(accounts[0]).id,
    amount: -1,
  });
  const ledger = yield* world.call("list_ledger_accounts");

  const system = (name: string) => present(ledger.find((each) => each.system === name)).id;

  return {
    world,
    accounts,
    categories: groups.flatMap((group) => group.categories.map((each) => each.id)),
    opening: system("opening"),
    uncategorized: system("uncategorized"),
  };
});

const of = <A>(items: readonly A[], index: number) => present(items[index % items.length]);

interface Target {
  readonly category?: string;
  readonly transferAccount?: string;
}

const target = (book: Book, own: string, { to }: Line, transferCategory: number | null): Target => {
  if (to.kind === "category") {
    return { category: of(book.categories, to.index) };
  }

  if (to.kind === "uncategorized") {
    return {};
  }

  const others = book.accounts.filter((account) => account.id !== own);
  const other = of(others, to.index);

  const crosses =
    present(book.accounts.find((account) => account.id === own)).onBudget && !other.onBudget;

  return crosses && transferCategory !== null
    ? { transferAccount: other.id, category: of(book.categories, transferCategory) }
    : { transferAccount: other.id };
};

const splitLine = (book: Book, own: string, each: Line, transferCategory: number | null) => {
  const placed = { amount: each.amount, ...target(book, own, each, transferCategory) };

  return each.memo === null ? placed : { ...placed, memo: each.memo };
};

const legAccount = (book: Book, { on }: Leg) => {
  if (on.kind === "account") {
    return of(book.accounts, on.index).id;
  }

  return on.kind === "category" ? of(book.categories, on.index) : book[on.kind];
};

const legPosting = (book: Book, leg: Leg) => {
  const plain = { amount: leg.amount, account: legAccount(book, leg) };
  const noted = leg.memo === null ? plain : { ...plain, memo: leg.memo };

  return leg.category === null ? noted : { ...noted, category: of(book.categories, leg.category) };
};

const make = Effect.fnUntraced(function* make(book: Book, drawn: Entry) {
  const { world } = book;
  const own = of(book.accounts, drawn.account).id;
  const { drawing, cleared, transferCategory } = drawn;
  const common = { date: DAY, account: own, cleared };

  if (drawing.kind === "single") {
    const made = yield* world.call("create_transaction", {
      ...common,
      amount: drawing.line.amount,
      ...target(book, own, drawing.line, transferCategory),
    });

    return made.id;
  }

  if (drawing.kind === "split") {
    const made = yield* world.call("create_transaction", {
      ...common,
      amount: drawing.lines.reduce((sum, each) => sum + each.amount, 0),
      splits: drawing.lines.map((each) => splitLine(book, own, each, transferCategory)),
    });

    return made.id;
  }

  if (drawing.kind === "journal") {
    const legs = drawing.legs.map((each) => legPosting(book, each));

    const made = yield* world.call("create_journal_entry", {
      date: DAY,
      postings: [
        ...legs,
        {
          account: of(book.accounts, drawing.closingAccount).id,
          amount: -legs.reduce((sum, each) => sum + each.amount, 0),
          cleared,
        },
      ],
    });

    return made.id;
  }

  const account = yield* world.call("create_account", {
    name: "Opened",
    balance: drawing.amount,
    date: DAY,
  });

  const { rows } = yield* world.call("list_transactions", { account: account.id });

  return present(rows[0]).transactionId;
});

const restatedLine = (each: Row["splits"][number], tx: Transaction) => {
  const said = { amount: each.amount, memo: each.memo };

  if (each.kind === "transfer") {
    const { categoryId } = present(tx.postings.find((p) => p.id === each.postingId));

    return { ...said, transferAccount: each.accountId, category: categoryId };
  }

  return { ...said, category: each.kind === "uncategorized" ? null : each.accountId };
};

const restated = (row: Row, tx: Transaction) => {
  if (row.counterpart.kind === "category" || row.counterpart.kind === "other") {
    return { category: row.counterpart.id };
  }

  if (row.counterpart.kind === "uncategorized") {
    return { category: null };
  }

  if (row.counterpart.kind === "transfer") {
    const transfer = { transferAccount: row.counterpart.id };

    return row.splits.length === 1
      ? { ...transfer, category: present(row.splits[0]).accountId }
      : transfer;
  }

  return { splits: row.splits.map((each) => restatedLine(each, tx)) };
};

const sidesOf = Effect.fnUntraced(function* sidesOf(book: Book, tx: Transaction) {
  const ledger = yield* book.world.call("list_ledger_accounts");

  const isSide = (id: string) => {
    const type = ledger.find((each) => each.id === id)?.type;

    return type === "asset" || type === "liability";
  };

  return [...new Set(tx.postings.map((p) => p.accountId).filter(isSide))];
});

const withTransaction = Effect.fnUntraced(function* withTransaction<E>(
  drawn: Entry,
  check: (book: Book, id: string, before: Transaction) => Effect.Effect<void, E>,
) {
  const book = yield* openBook();

  const made = yield* make(book, drawn).pipe(
    Effect.map((id) => ({ id })),
    Effect.catchIf(isRefusal, () => Effect.succeed(null)),
  );

  if (made === null) {
    return;
  }

  const { id } = made;

  if (drawn.reconcile) {
    const [side] = yield* sidesOf(book, yield* book.world.call("get_transaction", { id }));
    yield* book.world.call("reconcile_account", { id: present(side), balance: 0, adjust: true });
  }

  yield* check(book, id, yield* book.world.call("get_transaction", { id }));
});

beforeAll(freezeOnlyDate);

afterAll(thawClock);

const shown = (input: Target) =>
  input.transferAccount === undefined ? { category: input.category ?? null } : input;

const shownLine = (input: Target & { readonly amount: number }, memoed: string | null) => {
  const said = { amount: input.amount, memo: memoed, category: input.category ?? null };

  return input.transferAccount === undefined
    ? said
    : { ...said, transferAccount: input.transferAccount };
};

describe("the register shape", () => {
  it.effect(
    "restating what a transaction says changes no posting, from any side",
    () =>
      checkProperty(
        [entry],
        (drawn) =>
          withTransaction(drawn, (book, id, before) =>
            Effect.gen(function* restatingWhatATransactionSaysChanges() {
              const { world } = book;
              const read = () => world.call("get_transaction", { id });
              yield* world.call("update_transaction", { id });
              expect(yield* read(), "setting nothing").toEqual(before);

              for (const account of yield* sidesOf(book, before)) {
                const own = before.postings.find((each) => each.accountId === account);
                const { rows } = yield* world.call("list_transactions", { account });
                const row = rows.find((each) => each.transactionId === id);

                const oneLine =
                  before.postings.filter((each) => each.accountId === account).length === 1;

                const said = {
                  "the amount": { amount: present(own).amount },
                  "the cleared mark": { cleared: present(own).cleared },
                  "the row": restated(present(row), before),
                  "the row and its amount": {
                    amount: present(own).amount,
                    ...restated(present(row), before),
                  },
                };

                for (const [what, input] of Object.entries(said)) {
                  const saying = world.call("update_transaction", { id, account, ...input });
                  yield* oneLine ? saying : Effect.ignore(saying);
                  expect(yield* read(), `restating ${what}`).toEqual(before);
                }
              }
            }),
          ),
        assertion,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "a new amount on one line moves its two postings and nothing else",
    () =>
      checkProperty(
        [entry],
        (drawn) =>
          withTransaction(drawn, (book, id, before) =>
            Effect.gen(function* aNewAmountOnOneLine() {
              const { world } = book;
              const read = () => world.call("get_transaction", { id });

              if (before.postings.length !== 2) {
                return;
              }

              if (before.postings.some((each) => each.reconciled)) {
                return;
              }

              if (present(before.postings[0]).accountId === present(before.postings[1]).accountId) {
                return;
              }

              for (const account of yield* sidesOf(book, before)) {
                const own = before.postings.find((each) => each.accountId === account);
                yield* world.call("update_transaction", { id, account, amount: drawn.otherAmount });
                expect(yield* read(), "after the change").toEqual({
                  ...before,
                  postings: before.postings.map((each) => ({
                    ...each,
                    amount: each === own ? drawn.otherAmount : -drawn.otherAmount,
                  })),
                });
                yield* world.call("update_transaction", {
                  id,
                  account,
                  amount: present(own).amount,
                });
                expect(yield* read(), "after changing it back").toEqual(before);
              }
            }),
          ),
        assertion,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "an entry reads back as entered, in its postings and its register row",
    () =>
      checkProperty(
        [fc.array(line, { minLength: 1, maxLength: 4 }), pick, fc.option(pick, { nil: null })],
        (lines, accountIndex, transferCategory) =>
          Effect.gen(function* anEntryReadsBackAsEntered() {
            const book = yield* openBook();

            const account = of(book.accounts, accountIndex).id;
            const total = lines.reduce((sum, each) => sum + each.amount, 0);
            const inputs = lines.map((each) => splitLine(book, account, each, transferCategory));
            const single = present(lines[0]);

            const made = yield* book.world.call(
              "create_transaction",
              lines.length === 1
                ? {
                    date: DAY,
                    account,
                    amount: total,
                    ...target(book, account, single, transferCategory),
                  }
                : { date: DAY, account, amount: total, splits: inputs },
            );

            const oneLineMemo = (each: Line) => (lines.length === 1 ? null : each.memo);
            expect(made.postings[0]).toMatchObject({ accountId: account, amount: total });
            expect(made.postings.slice(1)).toMatchObject(
              lines.map((each, index) => {
                const input = present(inputs[index]);

                return {
                  accountId: input.transferAccount ?? input.category ?? book.uncategorized,
                  amount: -each.amount,
                  memo: oneLineMemo(each),
                  categoryId: input.transferAccount === undefined ? null : (input.category ?? null),
                };
              }),
            );
            const { rows } = yield* book.world.call("list_transactions", { account });
            const row = rows.find((each) => each.transactionId === made.id);
            expect(present(row).amount).toBe(total);

            expect(restated(present(row), made)).toEqual(
              lines.length === 1
                ? shown(target(book, account, single, transferCategory))
                : {
                    splits: inputs.map((input, index) =>
                      shownLine(input, present(lines[index]).memo),
                    ),
                  },
            );
          }),
        assertion,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});
