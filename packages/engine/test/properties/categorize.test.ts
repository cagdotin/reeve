import { afterAll, beforeAll, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import * as fc from "fast-check";
import { checkProperty } from "../helpers.ts";
import { DEFAULT_RUNS, runsOr, SEED } from "./budget.ts";
import { runSequence } from "./run.ts";
import type { Tally } from "./run.ts";
import { CATEGORIZE, STEP_KINDS } from "./steps.ts";
import { freezeOnlyDate, thawClock } from "./world.ts";

const NEVER = 3_600_000;

const AROUND_IT = [
  STEP_KINDS.create_transaction,
  STEP_KINDS.update_transaction,
  STEP_KINDS.reconcile_account,
  STEP_KINDS.delete_category,
  STEP_KINDS.undo,
  STEP_KINDS.redo,
];

const sequence = fc.array(
  fc.oneof(
    { weight: 30, arbitrary: CATEGORIZE.steps.arbitrary },
    ...AROUND_IT.map(({ steps }) => steps),
  ),
  { maxLength: 20, size: "max" },
);

beforeAll(freezeOnlyDate);

afterAll(thawClock);

it.effect(
  "categorizing between other writes keeps the ledger's rules and makes no rule",
  () =>
    Effect.gen(function* keepsTheRules() {
      const tally: Tally = new Map();
      yield* checkProperty([sequence], (drawn) => Effect.asVoid(runSequence(drawn, tally)), {
        numRuns: runsOr(DEFAULT_RUNS),
        seed: SEED,
        includeErrorInReport: true,
      });
      const { ok = 0, refused = 0 } = tally.get(CATEGORIZE.op) ?? {};
      expect(ok).toBeGreaterThan(0);
      expect(refused).toBeGreaterThan(0);
    }),
  // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties)
  { timeout: NEVER },
);
