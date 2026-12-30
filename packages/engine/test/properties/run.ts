import { Effect, Schema } from "effect";
import {
  clearedMarksStay,
  everyCentHasAPlace,
  mergeKeepsBothCopies,
  noRuleRefuses,
  onlyLearningRewritesRules,
  pickedCategoryStays,
  postingsOf,
  reconciledPostings,
  reconciledPostingsStay,
  referencesExist,
  refusalChangedNothing,
  restored,
  rolloverAfter,
  rolloverAsSaid,
  ruleBodies,
  RuleBroken,
  transactionsBalance,
  transferCategoriesStay,
} from "./rules.ts";
import type { Postings, Reconciled, Rollover, RuleBodies } from "./rules.ts";
import {
  allTransactions,
  emptyPools,
  refreshTransactionsAfter,
  SETUP,
  STEP_KINDS,
} from "./steps.ts";
import type { Context, Step } from "./steps.ts";
import { isRefusal, openWorld } from "./world.ts";
import type { Dump, World } from "./world.ts";
import { present, sha256 } from "../helpers.ts";
import type { OperationFailure } from "../helpers.ts";

export type Tally = Map<string, { ok: number; refused: number; reasons: Map<string, number> }>;

const count = (tally: Tally, op: string) => {
  const entry = tally.get(op) ?? { ok: 0, refused: 0, reasons: new Map() };
  tally.set(op, entry);

  return entry;
};

type Outcome =
  | { readonly ok: true; readonly value: any }
  | { readonly ok: false; readonly why: string };

const attempt = (
  world: World,
  op: string,
  input: Record<string, unknown>,
): Effect.Effect<Outcome, OperationFailure> =>
  world.run(op, input).pipe(
    Effect.map((value): Outcome => ({ ok: true, value })),
    Effect.catchIf(isRefusal, (error) =>
      Effect.succeed<Outcome>({ ok: false, why: `${error._tag}: ${error.message}` }),
    ),
  );

interface State {
  readonly dump: Dump;
  readonly reconciled: Reconciled;
  readonly postings: Postings;
  readonly rules: RuleBodies;
  readonly rollover: Rollover;
}

interface Timeline {
  states: State[];
  at: number;
}

const stateOf = (world: World, rollover: Rollover): State => ({
  dump: world.dump(),
  reconciled: reconciledPostings(world),
  postings: postingsOf(world),
  rules: ruleBodies(world),
  rollover,
});

const checkInvariants = Effect.fnUntraced(function* checkInvariants(world: World) {
  transactionsBalance(world);
  referencesExist(world);
  yield* everyCentHasAPlace(world);
});

const reverse = Effect.fnUntraced(function* reverse(
  world: World,
  op: "undo" | "redo",
  expected: Dump,
  what: string,
) {
  const { done } = yield* world.call(op);

  if (!done) {
    throw new RuleBroken({ rule: "Rule 6: undo and redo", detail: `${op} found nothing ${what}` });
  }

  restored(expected, world.dump(), `${op} ${what}`);
});

const walk = Effect.fnUntraced(function* walk(
  world: World,
  timeline: Timeline,
  op: "undo" | "redo",
  done: boolean,
) {
  const now = present(timeline.states[timeline.at]);
  const target = op === "undo" ? timeline.at - 1 : timeline.at + 1;
  const expected = timeline.states[target];

  if (!done) {
    if (expected !== undefined) {
      throw new RuleBroken({
        rule: "Rule 6: undo and redo",
        detail: `${op} did nothing with a step to reverse`,
      });
    }

    restored(now.dump, world.dump(), `${op} with nothing to reverse`);

    return;
  }

  if (expected === undefined) {
    throw new RuleBroken({
      rule: "Rule 6: undo and redo",
      detail: `${op} reversed a step no write recorded`,
    });
  }

  restored(expected.dump, world.dump(), `${op} to state ${target}`);
  const opposite = op === "undo" ? "redo" : "undo";
  yield* reverse(world, opposite, now.dump, `after the ${op}`);
  yield* reverse(world, op, expected.dump, `again after the ${opposite}`);
  timeline.at = target;
});

const afterWrite = Effect.fnUntraced(function* afterWrite(
  world: World,
  timeline: Timeline,
  op: string,
  input: Record<string, any>,
  result: any,
  before: State,
  stepBefore: number | null,
) {
  const after = stateOf(world, rolloverAfter(before.rollover, op, input));
  reconciledPostingsStay(before.reconciled, after.reconciled, op, input);
  clearedMarksStay(before.postings, after.postings, before.rules, op, input);
  transferCategoriesStay(before.postings, after.postings, before.rules, op, input);
  pickedCategoryStays(world, op, input, result);
  onlyLearningRewritesRules(before.rules, after.rules, op);

  if (op === "merge_transactions") {
    mergeKeepsBothCopies(before.postings, after.postings, input);
  }

  yield* rolloverAsSaid(world, after.rollover);
  timeline.states.length = timeline.at + 1;
  const recorded = world.latestUndoStep() !== stepBefore;

  if (!recorded) {
    restored(before.dump, after.dump, `${op} recorded no undo step`);

    return;
  }

  yield* reverse(world, "undo", before.dump, `of ${op}`);
  yield* reverse(world, "redo", after.dump, `of ${op}`);
  timeline.states.push(after);
  timeline.at += 1;
});

const runStep = Effect.fnUntraced(function* runStep(
  context: Context,
  timeline: Timeline,
  tally: Tally,
  step: Step,
) {
  const { world, pools } = context;
  const kind = STEP_KINDS[step.op];
  const drawnInput = kind.input(step.args, context);
  const input = Effect.isEffect(drawnInput) ? yield* drawnInput : drawnInput;
  const before = present(timeline.states[timeline.at]);
  const whole = { ...world.dump(), ...world.bookkeeping() };
  const stepBefore = world.latestUndoStep();
  const outcome = yield* attempt(world, step.op, input);
  const counts = count(tally, step.op);

  if (!outcome.ok) {
    counts.refused += 1;
    const reason = outcome.why.replaceAll(/[0-9a-f-]{36}|-?\d+/g, "#");
    counts.reasons.set(reason, (counts.reasons.get(reason) ?? 0) + 1);
    refusalChangedNothing(whole, world.fullDump(), step.op, outcome.why);
    yield* noRuleRefuses(world, step.op, input, outcome.why);

    return `${step.op} refused: ${outcome.why}`;
  }

  counts.ok += 1;
  kind.made?.(outcome.value, pools, step.args);

  if (refreshTransactionsAfter.has(step.op)) {
    yield* allTransactions(context);
  }

  if (step.op === "undo" || step.op === "redo") {
    yield* walk(world, timeline, step.op, outcome.value.done);
    yield* checkInvariants(world);

    return `${step.op} ${outcome.value.done}`;
  }

  yield* checkInvariants(world);
  yield* afterWrite(world, timeline, step.op, input, outcome.value, before, stepBefore);

  return `${step.op} ok`;
});

export const runSequence = Effect.fnUntraced(function* runSequence(
  steps: readonly Step[],
  tally: Tally = new Map(),
  finish: (world: World) => Effect.Effect<void, OperationFailure> = () => Effect.void,
) {
  const world = yield* openWorld;

  const pools = emptyPools();

  for (const group of yield* world.call("list_categories")) {
    pools.groups.push(group.id);

    for (const category of group.categories) {
      pools.categories.push(category.id);
    }
  }

  const context: Context = { world, pools };
  const timeline: Timeline = { states: [stateOf(world, new Map())], at: 0 };
  const trace: string[] = [];

  for (const step of SETUP) {
    const outcome = yield* runStep(context, timeline, tally, step);

    if (outcome.includes(" refused: ")) {
      throw new Error(`The setup was refused: ${outcome}`);
    }
  }

  for (const account of yield* world.call("list_ledger_accounts")) {
    if (account.system !== null) {
      pools.system.push(account.id);
    }
  }

  for (const [index, step] of steps.entries()) {
    const outcome = yield* runStep(context, timeline, tally, step).pipe(
      Effect.catchDefect((defect) =>
        Effect.die(
          Schema.is(RuleBroken)(defect)
            ? new RuleBroken({ rule: `Step ${index}: ${defect.rule}`, detail: defect.detail })
            : defect,
        ),
      ),
    );

    trace.push(outcome);
  }

  yield* finish(world);
  const final = yield* sha256(new TextEncoder().encode(JSON.stringify(world.fullDump())));

  return { trace, final };
}, Effect.scoped);
