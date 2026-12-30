import { Effect } from "effect";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runsOr, SEED } from "./budget.ts";
import { dumpDifference, freezeOnlyDate, openWorld, thawClock } from "./world.ts";
import type { World } from "./world.ts";
import { checkProperty, present } from "../helpers.ts";
import type { RuleAction, RuleCondition, RuleStage } from "@reeve/contract/catalog";

const NEVER = 3_600_000;

const settings = { numRuns: runsOr(20), seed: SEED, includeErrorInReport: true };

const DAY = "2026-06-10";

const condition = fc.oneof(
  fc.record({
    op: fc.constant("contains"),
    field: fc.constant("imported_payee"),
    value: fc.constantFrom("a", "e", "x"),
  }),
  fc.record({
    op: fc.constantFrom("gt", "lt"),
    field: fc.constant("amount"),
    value: fc.constantFrom(-1000, 0, 1000),
  }),
  fc.record({ op: fc.constant("is"), field: fc.constant("date"), value: fc.constant(DAY) }),
);

const fixedAction = fc.oneof(
  fc.record({
    op: fc.constant("set"),
    field: fc.constant("category"),
    value: fc.nat({ max: 99 }),
  }),
  fc.record({
    op: fc.constant("set"),
    field: fc.constant("notes"),
    value: fc.constantFrom("from a rule", "other"),
  }),
  fc.record({ op: fc.constant("set"), field: fc.constant("cleared"), value: fc.boolean() }),
  fc.record({
    op: fc.constant("set"),
    field: fc.constant("payee"),
    value: fc.nat({ max: 99 }),
  }),
);

const splitting = [
  { op: "set-split-amount", splitIndex: 1, method: "fixed-percent", value: 50 },
  { op: "set-split-amount", splitIndex: 2, method: "remainder" },
] as const;

const rule = fc.record({
  conditions: fc.array(condition, { minLength: 1, maxLength: 2 }),
  actions: fc.oneof(
    { weight: 5, arbitrary: fc.array(fixedAction, { minLength: 1, maxLength: 3 }) },
    { weight: 1, arbitrary: fc.constant(splitting) },
  ),
  stage: fc.constantFrom("pre", "default", "post"),
});

const moneyAction = fc.oneof(
  fc.record({
    op: fc.constant("set"),
    field: fc.constant("amount"),
    value: fc.constantFrom(-999, 123),
  }),
  fc.record({ op: fc.constant("set"), field: fc.constant("account"), value: fc.nat({ max: 2 }) }),
  fc.constant({ op: "append-notes", value: " more" }),
  fc.constant({ op: "prepend-notes", value: "more " }),
  fixedAction,
);

const transaction = fc.record({
  kind: fc.constantFrom("plain", "category", "transfer", "offBudgetTransfer", "split", "opening"),
  amount: fc.integer({ min: -5000, max: 5000 }).filter((each) => each !== 0),
  payee: fc.constantFrom("Rewe", "Aldi", "Shell"),
  cleared: fc.boolean(),
});

type Drawn = typeof transaction extends fc.Arbitrary<infer A> ? A : never;

interface Book {
  readonly world: World;
  readonly checking: string;
  readonly savings: string;
  readonly card: string;
  readonly categories: readonly string[];
  readonly payees: readonly string[];
}

const openBook = Effect.fnUntraced(function* openBook() {
  const world = yield* openWorld;

  const make = Effect.fnUntraced(function* make(name: string, onBudget: boolean) {
    return (yield* world.call("create_account", { name, onBudget })).id;
  });

  const payees = [];

  for (const name of ["Rewe", "Aldi", "Shell"]) {
    payees.push((yield* world.call("create_payee", { name })).id);
  }

  return {
    world,
    checking: yield* make("Checking", true),
    savings: yield* make("Savings", false),
    card: yield* make("Card", true),
    categories: (yield* world.call("list_categories")).flatMap((group) =>
      group.categories.map((each) => each.id),
    ),
    payees,
  };
});

const addTransaction = Effect.fnUntraced(function* addTransaction(
  book: Book,
  each: Drawn,
  category: number,
) {
  const { world, checking, savings, card, categories } = book;

  const base = {
    date: DAY,
    account: checking,
    amount: each.amount,
    payee: each.payee,
    cleared: each.cleared,
  };

  const pick = (index: number) => present(categories[index % categories.length]);

  switch (each.kind) {
    case "plain": {
      return yield* world.call("create_transaction", base);
    }

    case "category": {
      return yield* world.call("create_transaction", { ...base, category: pick(category) });
    }

    case "transfer": {
      return yield* world.call("create_transaction", { ...base, transferAccount: card });
    }

    case "offBudgetTransfer": {
      return yield* world.call("create_transaction", {
        ...base,
        transferAccount: savings,
        category: pick(category),
      });
    }

    case "split": {
      return yield* world.call("create_transaction", {
        ...base,
        splits: [
          { amount: each.amount - 1, category: pick(category) },
          { amount: 1, category: pick(category + 1), memo: "the rest" },
        ],
      });
    }

    case "opening": {
      return yield* world.call("create_account", {
        name: `Opened ${each.amount}`,
        balance: each.amount,
        date: DAY,
      });
    }
  }
});

const writeRule = (
  book: Book,
  drawn: {
    readonly conditions: readonly RuleCondition[];
    readonly stage: RuleStage;
    readonly actions: readonly RuleAction[];
  },
) =>
  book.world.call("create_rule", {
    stage: drawn.stage,
    conditions: drawn.conditions,
    recategorize: false,
    actions: drawn.actions.map((action) => {
      const named: Record<string, readonly string[]> = {
        category: book.categories,
        payee: book.payees,
        account: [book.checking, book.savings, book.card],
      };

      const from = action.op === "set" ? named[action.field] : undefined;

      return from === undefined || action.op !== "set"
        ? action
        : { ...action, value: from[Number(action.value) % from.length] };
    }),
  });

const allIds = Effect.fnUntraced(function* allIds(world: World) {
  const rows = world.all<{ id: string }>("SELECT id FROM transactions ORDER BY rowid");

  return rows.map((row) => row.id);
});

beforeAll(freezeOnlyDate);

afterAll(thawClock);

describe("apply_rules", () => {
  it.effect(
    "twice is once, for rules that set fixed values on fields no condition reads",
    () =>
      checkProperty(
        [
          fc.array(rule, { minLength: 1, maxLength: 4 }),
          fc.array(fc.tuple(transaction, fc.nat({ max: 99 })), { minLength: 1, maxLength: 6 }),
        ],
        (rules, transactions) =>
          Effect.gen(function* twiceIsOnceForRulesThat() {
            const book = yield* openBook();
            const { world } = book;

            for (const [each, category] of transactions) {
              yield* addTransaction(book, each, category);
            }

            for (const each of rules) {
              yield* writeRule(book, each);
            }

            const ids = yield* allIds(world);
            yield* world.call("apply_rules", { ids });
            const once = world.dump();
            const again = yield* world.call("apply_rules", { ids });
            expect(dumpDifference(once, world.dump()), "the second run").toBeNull();
            expect(
              again.updated.map((each) => each.id),
              "what the second run reports",
            ).toEqual([]);
          }),
        settings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "a rule never makes it refuse, whatever it does to the money",
    () =>
      checkProperty(
        [
          fc.array(
            fc.record({
              conditions: fc.array(condition, { minLength: 1, maxLength: 2 }),
              actions: fc.oneof(
                fc.array(moneyAction, { minLength: 1, maxLength: 3 }),
                fc.constant(splitting),
              ),
              stage: fc.constantFrom("pre", "default", "post"),
            }),
            { minLength: 1, maxLength: 4 },
          ),
          fc.array(fc.tuple(transaction, fc.nat({ max: 99 })), { minLength: 1, maxLength: 6 }),
          fc.boolean(),
        ],
        (rules, transactions, reconcile) =>
          Effect.gen(function* aRuleNeverMakesItRefuse() {
            const book = yield* openBook();
            const { world } = book;

            for (const [each, category] of transactions) {
              yield* addTransaction(book, each, category);
            }

            if (reconcile) {
              yield* world.call("reconcile_account", {
                id: book.checking,
                balance: 0,
                adjust: true,
              });
            }

            for (const each of rules) {
              yield* writeRule(book, each);
            }

            const ids = yield* allIds(world);
            const { updated, deleted } = yield* world.call("apply_rules", { ids });
            expect(updated.length + deleted.length).toBeLessThanOrEqual(ids.length);
          }),
        settings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect("a rule's notes grow every run, as in Actual, so running twice is not once", () =>
    Effect.gen(function* aRuleSNotesGrowEvery() {
      const book = yield* openBook();
      const { world } = book;

      const { id } = yield* world.call("create_transaction", {
        date: DAY,
        account: book.checking,
        amount: -100,
        notes: "lunch",
      });

      yield* world.call("create_rule", {
        conditions: [{ op: "lt", field: "amount", value: 0 }],
        actions: [{ op: "append-notes", value: " #food" }],
      });
      yield* world.call("apply_rules", { ids: [id] });
      yield* world.call("apply_rules", { ids: [id] });
      expect((yield* world.call("get_transaction", { id })).notes).toBe("lunch #food #food");
    }),
  );

  it.effect(
    "a rule feeding another rule's condition needs a second run, so twice is not once",
    () =>
      Effect.gen(function* aRuleFeedingAnotherRuleS() {
        const book = yield* openBook();
        const { world } = book;

        const { id } = yield* world.call("create_transaction", {
          date: DAY,
          account: book.checking,
          amount: -100,
        });

        yield* world.call("create_rule", {
          stage: "pre",
          conditions: [{ op: "is", field: "notes", value: "seen" }],
          actions: [{ op: "set", field: "cleared", value: true }],
        });
        yield* world.call("create_rule", {
          stage: "post",
          conditions: [{ op: "lt", field: "amount", value: 0 }],
          actions: [{ op: "set", field: "notes", value: "seen" }],
        });

        const cleared = Effect.fnUntraced(function* cleared() {
          return present(
            (yield* world.call("get_transaction", { id })).postings.find(
              (each) => each.accountId === book.checking,
            ),
          ).cleared;
        });

        yield* world.call("apply_rules", { ids: [id] });
        expect(yield* cleared()).toBe(false);
        yield* world.call("apply_rules", { ids: [id] });
        expect(yield* cleared()).toBe(true);
      }),
  );
});
