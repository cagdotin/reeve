import { Effect } from "effect";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runsOr, SEED } from "./budget.ts";
import { freezeOnlyDate, openWorld, thawClock, THIS_MONTH } from "./world.ts";
import { checkProperty, present, trackingOf } from "../helpers.ts";

const NEVER = 3_600_000;

const settings = { numRuns: runsOr(15), seed: SEED, includeErrorInReport: true };

const entry = fc.record({
  day: fc.constantFrom("2026-05-10", "2026-06-02", "2026-06-20"),
  amount: fc.integer({ min: -100_000, max: 100_000 }).filter((each) => each !== 0),
  kind: fc.constantFrom(
    "category",
    "income",
    "uncategorized",
    "withinBudget",
    "offBudget",
    "offBudgetCategory",
    "intoBudget",
    "offBudgetOnly",
  ),
  category: fc.nat({ max: 99 }),
});

const assigned = fc.record({
  month: fc.constantFrom("2026-05", THIS_MONTH),
  category: fc.nat({ max: 99 }),
  amount: fc.integer({ min: -100_000, max: 100_000 }),
});

beforeAll(freezeOnlyDate);

afterAll(thawClock);

describe("a tracking book", () => {
  it.effect(
    "saved in a month is what the budget accounts gained, leaving out Uncategorized",
    () =>
      checkProperty(
        [
          fc.array(entry, { maxLength: 12 }),
          fc.array(assigned, { maxLength: 6 }),
          fc.integer({ min: 0, max: 100_000 }),
        ],
        (entries, budgets, opening) =>
          Effect.gen(function* savedInAMonthIsWhat() {
            const world = yield* openWorld;

            yield* world.call("update_book", { budgetType: "tracking" });

            const make = Effect.fnUntraced(function* make(
              name: string,
              onBudget: boolean,
              balance = 0,
            ) {
              return (yield* world.call("create_account", {
                name,
                onBudget,
                balance,
                date: "2026-05-01",
              })).id;
            });

            const checking = yield* make("Checking", true, opening);
            const card = yield* make("Card", true);
            const savings = yield* make("Savings", false, 5000);
            const brokerage = yield* make("Brokerage", false);
            const groups = yield* world.call("list_categories");

            const inGroups = (income: boolean) =>
              groups
                .filter((group) => group.isIncome === income)
                .flatMap((group) => group.categories.map((each) => each.id));

            const [expenses, incomes] = [inGroups(false), inGroups(true)];
            const of = (items: readonly string[], at: number) => present(items[at % items.length]);

            for (const each of entries) {
              const base = { date: each.day, account: checking, amount: each.amount };

              const lines = {
                category: { category: of(expenses, each.category) },
                income: { category: of(incomes, each.category) },
                uncategorized: {},
                withinBudget: { transferAccount: card },
                offBudget: { transferAccount: savings },
                offBudgetCategory: {
                  transferAccount: savings,
                  category: of(expenses, each.category),
                },
                intoBudget: { account: savings, transferAccount: checking },
                offBudgetOnly: { account: savings, transferAccount: brokerage },
              }[each.kind];

              yield* world.call("create_transaction", { ...base, ...lines });
            }

            for (const each of budgets) {
              yield* world.call("set_budget", {
                month: each.month,
                category: of([...expenses, ...incomes], each.category),
                amount: each.amount,
              });
            }

            for (const month of ["2026-05", THIS_MONTH]) {
              const budget = yield* world.call("get_budget", { month });

              const [{ gained }] = world.all<{ gained: number | null }>(
                `SELECT sum(p.amount) AS gained
                   FROM postings p JOIN transactions t ON t.id = p.transaction_id
                   JOIN accounts a ON a.id = p.account_id
                   WHERE a.on_budget = 1 AND a.type IN ('asset', 'liability')
                     AND t.date / 100 = ${Number(month.replace("-", ""))}`,
              ) as [{ gained: number | null }];

              const [{ uncategorized }] = world.all<{ uncategorized: number | null }>(
                `SELECT sum(-p.amount) AS uncategorized
                   FROM postings p JOIN transactions t ON t.id = p.transaction_id
                   JOIN accounts a ON a.id = p.account_id
                   WHERE a.system = 'uncategorized'
                     AND t.date / 100 = ${Number(month.replace("-", ""))}`,
              ) as [{ uncategorized: number | null }];

              const summary = trackingOf(budget.months[0]);
              expect([month, summary.saved + (uncategorized ?? 0)]).toEqual([month, gained ?? 0]);
            }
          }),
        settings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});
