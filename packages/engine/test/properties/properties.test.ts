import { Effect } from "effect";
import { currentMonth, today } from "@reeve/contract/rules";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runSequence } from "./run.ts";
import type { Tally } from "./run.ts";
import { coverage, STEP_KINDS, stepArbitrary } from "./steps.ts";
import { DEFAULT_RUNS, runsOr, SEED as seed } from "./budget.ts";
import { BEYOND_UNDO, freezeOnlyDate, NOW, openWorld, thawClock, THIS_MONTH } from "./world.ts";
import { checkProperty, present } from "../helpers.ts";

const MAX_STEPS = 40;

const LONG_ENOUGH_FOR_EVERY_STEP_KIND_TO_SUCCEED = 500;

const runs = runsOr(DEFAULT_RUNS);

const report = process.env.REEVE_PROPERTY_REPORT !== undefined;

const shrinkUnlessTheBenchmarkWantsTheFirstFailure = process.env.REEVE_PROPERTY_SHRINK !== "0";

const sequence = fc.array(stepArbitrary, { maxLength: MAX_STEPS, size: "max" });

const tally: Tally = new Map();

let steps = 0;

beforeAll(freezeOnlyDate);

afterAll(thawClock);

describe("the ledger under random operations", () => {
  it.effect(
    "keeps the rules after every step",
    () =>
      Effect.gen(function* keepsTheRulesAfterEveryStep() {
        yield* checkProperty(
          [sequence],
          (drawn) => {
            steps += drawn.length;
            return Effect.asVoid(runSequence(drawn, tally));
          },
          {
            numRuns: runs,
            seed,
            endOnFailure: !shrinkUnlessTheBenchmarkWantsTheFirstFailure,
            includeErrorInReport: true,
          },
        );
        if (report) {
          printReport();
        }
        expect(runs >= LONG_ENOUGH_FOR_EVERY_STEP_KIND_TO_SUCCEED ? neverRan() : []).toEqual([]);
      }),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: 3_600_000,
    },
  );
});

describe("the harness", () => {
  it.effect("lives on the fixed clock, in the date helpers and the book", () =>
    Effect.gen(function* livesOnTheFixedClockIn() {
      expect(today()).toBe(`${THIS_MONTH}-15`);
      expect(currentMonth()).toBe(THIS_MONTH);
      const world = yield* openWorld;
      yield* world.call("create_account", { name: "Checking", balance: 100 });
      const [row] = world.db.all<{ date: number; created_at: number }>(
        "SELECT date, created_at FROM transactions",
      );
      expect(row).toEqual({ date: 20_260_615, created_at: NOW });
    }),
  );

  it.effect("replays a seed exactly, down to the final database", () =>
    Effect.gen(function* replaysASeedExactlyDownTo() {
      const drawn = present(
        fc.sample(fc.array(stepArbitrary, { minLength: 30, maxLength: 30 }), {
          seed,
          numRuns: 1,
        })[0],
      );
      const [first, second] = [yield* runSequence(drawn), yield* runSequence(drawn)];
      expect(second).toEqual(first);
      expect(first.trace).toHaveLength(30);
    }),
  );
  it.effect("knows that an import of only duplicates files its rows past undo", () =>
    Effect.gen(function* knowsWhatIsFiledPastUndo() {
      const day = "2026-06-01";
      const entered = STEP_KINDS.create_transaction.of({
        date: day,
        account: 0,
        payee: undefined,
        cleared: false,
        entry: { amount: -777, line: { to: "nothing" } },
      });
      const imported = STEP_KINDS.import_transactions.of({
        account: 0,
        reconcile: true,
        rows: [
          { date: day, amount: -777, payee: undefined, importedId: undefined, cleared: false },
        ],
      });
      const [undo, redo] = [STEP_KINDS.undo.of({}), STEP_KINDS.redo.of({})];
      const { trace } = yield* runSequence([entered, imported, undo, redo, undo, redo]);
      expect(trace).toEqual([
        "create_transaction ok",
        "import_transactions ok",
        "undo true",
        "redo true",
        "undo true",
        "redo true",
      ]);
    }),
  );
  it("only draws write operations of the catalog", () => {
    expect(coverage().notWrites).toEqual([]);
  });
  it.effect("records undo for every table but the bookkeeping, generated or not", () =>
    Effect.gen(function* recordsUndoForEveryTableBut() {
      const world = yield* openWorld;
      const unrecorded = world.db.all<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%'
         AND name NOT IN ('__migrations', 'undo_log', 'undo_state', ${BEYOND_UNDO.map((table) => `'${table}'`).join(", ")})
         AND 'undo_' || name || '_delete' NOT IN
           (SELECT name FROM sqlite_master WHERE type = 'trigger')`,
      );
      expect(unrecorded).toEqual([]);
    }),
  );
});

const neverRan = () => coverage().covered.filter((name) => (tally.get(name)?.ok ?? 0) === 0);

const printReport = () => {
  const { writes, covered, notCovered } = coverage();
  const refused = [...tally.values()].reduce((sum, each) => sum + each.refused, 0);
  const ok = [...tally.values()].reduce((sum, each) => sum + each.ok, 0);
  const lines = [
    `seed ${seed}, ${runs} runs, ${steps} drawn steps: ${ok} ran, ${refused} refused`,
    `write operations: ${covered.length} of ${writes.length} covered`,
    ...covered.map((name) => {
      const each = tally.get(name);
      return `  ${name}: ${each?.ok ?? 0} ok, ${each?.refused ?? 0} refused`;
    }),
    `not covered (${notCovered.length}): ${notCovered.join(", ")}`,
    ...[...tally].flatMap(([name, each]) =>
      [...each.reasons].map(([why, times]) => `refused ${name} x${times}: ${why}`),
    ),
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
};
