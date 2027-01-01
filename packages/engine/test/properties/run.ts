import { Effect, Schema } from "effect";
import { Transaction } from "@reeve/contract";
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
  rowsFiledBy,
  transactionsBalance,
  transferCategoriesStay,
  withFiled,
  writeOf,
} from "./rules.ts";
import type { Postings, Reconciled, Rollover, RuleBodies, Write } from "./rules.ts";
import { allTransactions, emptyPools, madeRows, refreshTransactionsAfter, SETUP } from "./steps.ts";
import type { Context, Step } from "./steps.ts";
import { isRefusal, openWorld } from "./world.ts";
import type { Dump, JsonRecord, World } from "./world.ts";
import { present, sha256 } from "../helpers.ts";
import type { OperationFailure } from "../helpers.ts";

export type Tally = Map<string, { ok: number; refused: number; reasons: Map<string, number> }>;

const count = (tally: Tally, op: string) => {
  const entry = tally.get(op) ?? { ok: 0, refused: 0, reasons: new Map() };
  tally.set(op, entry);
  return entry;
};

type Outcome =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly why: string };

const refused = ({ _tag, message }: OperationFailure) =>
  Effect.succeed<Outcome>({ ok: false, why: `${_tag}: ${message}` });

const attempt = (
  world: World,
  op: string,
  input: JsonRecord,
): Effect.Effect<Outcome, OperationFailure> =>
  world.run(op, input).pipe(
    Effect.map((answer): Outcome => ({ ok: true, value: answer })),
    Effect.catchIf(isRefusal, refused),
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
  write: Write,
  created: Transaction | null,
  before: State,
  stepBefore: number | null,
) {
  const { op } = write;
  const after = stateOf(world, rolloverAfter(before.rollover, write));
  reconciledPostingsStay(before.reconciled, after.reconciled, write);
  clearedMarksStay(before.postings, after.postings, before.rules, write);
  transferCategoriesStay(before.postings, after.postings, before.rules, write);
  if (created !== null) {
    pickedCategoryStays(world, write, created);
  }
  onlyLearningRewritesRules(before.rules, after.rules, op);
  if (op === "merge_transactions") {
    mergeKeepsBothCopies(before.postings, after.postings, write);
  }
  yield* rolloverAsSaid(world, after.rollover);
  const recorded = world.latestUndoStep() !== stepBefore;
  if (!recorded) {
    const filed = rowsFiledBy(write, before.dump, after.dump);
    timeline.states = timeline.states.map((state) => ({
      ...state,
      dump: withFiled(state.dump, filed),
    }));
    restored(withFiled(before.dump, filed), after.dump, `${op} recorded no undo step`);
    return;
  }
  timeline.states.length = timeline.at + 1;
  yield* reverse(world, "undo", before.dump, `of ${op}`);
  yield* reverse(world, "redo", after.dump, `of ${op}`);
  timeline.states.push(after);
  timeline.at += 1;
});

const decodeTransaction = Schema.decodeUnknownSync(Transaction);

const decodeDone = Schema.decodeUnknownSync(Schema.Struct({ done: Schema.Boolean }));

const openContext = Effect.gen(function* openContext() {
  const world = yield* openWorld;
  const pools = emptyPools();
  for (const group of yield* world.call("list_categories")) {
    pools.groups.push(group.id);
    for (const category of group.categories) {
      pools.categories.push(category.id);
    }
  }
  return { world, pools } satisfies Context;
});

const takeStep = Effect.fnUntraced(function* takeStep(context: Context, tally: Tally, step: Step) {
  const { world, pools } = context;
  const drawnInput = step.input(context);
  const input = Effect.isEffect(drawnInput) ? yield* drawnInput : drawnInput;
  const outcome = yield* attempt(world, step.op, input);
  const counts = count(tally, step.op);
  if (!outcome.ok) {
    counts.refused += 1;
    const reason = outcome.why.replaceAll(/[0-9a-f-]{36}|-?\d+/gu, "#");
    counts.reasons.set(reason, (counts.reasons.get(reason) ?? 0) + 1);
    return { input, outcome };
  }
  counts.ok += 1;
  if (step.made !== undefined) {
    const { value } = outcome;
    for (const made of madeRows(Array.isArray(value) ? value : [value])) {
      step.made(made, pools);
    }
  }
  if (refreshTransactionsAfter.has(step.op)) {
    yield* allTransactions(context);
  }
  return { input, outcome };
});

const runStep = Effect.fnUntraced(function* runStep(
  context: Context,
  timeline: Timeline,
  tally: Tally,
  step: Step,
) {
  const { world } = context;
  const before = present(timeline.states[timeline.at]);
  const whole = { ...world.dump(), ...world.bookkeeping() };
  const stepBefore = world.latestUndoStep();
  const { input, outcome } = yield* takeStep(context, tally, step);
  if (!outcome.ok) {
    refusalChangedNothing(whole, world.fullDump(), step.op, outcome.why);
    yield* noRuleRefuses(world, step.op, input, outcome.why);
    return `${step.op} refused: ${outcome.why}`;
  }
  if (step.op === "undo" || step.op === "redo") {
    const { done } = decodeDone(outcome.value);
    yield* walk(world, timeline, step.op, done);
    yield* checkInvariants(world);
    return `${step.op} ${done}`;
  }
  yield* checkInvariants(world);
  const created = step.op === "create_transaction" ? decodeTransaction(outcome.value) : null;
  yield* afterWrite(world, timeline, writeOf(step.op, input), created, before, stepBefore);
  return `${step.op} ok`;
});

const checkSetup = Effect.gen(function* checkSetup() {
  const context = yield* openContext;
  const timeline: Timeline = { states: [stateOf(context.world, new Map())], at: 0 };
  for (const step of SETUP) {
    yield* runStep(context, timeline, new Map(), step);
  }
  return timeline.states;
}).pipe(Effect.scoped);

let statesOfTheCheckedSetup: readonly State[] | undefined;

const setUp = Effect.fnUntraced(function* setUp(tally: Tally) {
  statesOfTheCheckedSetup ??= yield* checkSetup;
  const states = [...statesOfTheCheckedSetup];
  const context = yield* openContext;
  const { world, pools } = context;
  for (const step of SETUP) {
    const { outcome } = yield* takeStep(context, tally, step);
    if (!outcome.ok) {
      throw new Error(`The setup was refused: ${step.op}: ${outcome.why}`);
    }
  }
  restored(present(states.at(-1)).dump, world.dump(), "the setup again, unchecked,");
  for (const account of yield* world.call("list_ledger_accounts")) {
    if (account.system !== null) {
      pools.system.push(account.id);
    }
  }
  const timeline: Timeline = { states, at: states.length - 1 };
  return { context, timeline };
});

interface Hooks {
  readonly begin?: (context: Context) => Effect.Effect<void, OperationFailure>;
  readonly afterWrite?: (step: Step, context: Context) => Effect.Effect<void, OperationFailure>;
  readonly finish?: (world: World) => Effect.Effect<void, OperationFailure>;
}

export const runSequence = Effect.fnUntraced(function* runSequence(
  steps: readonly Step[],
  tally: Tally = new Map(),
  {
    begin = () => Effect.void,
    afterWrite: check = () => Effect.void,
    finish = () => Effect.void,
  }: Hooks = {},
) {
  const { context, timeline } = yield* setUp(tally);
  const { world } = context;
  yield* begin(context);
  const trace: string[] = [];
  for (const [index, step] of steps.entries()) {
    const outcome = yield* runStep(context, timeline, tally, step).pipe(
      Effect.tap((said) => (said === `${step.op} ok` ? check(step, context) : Effect.void)),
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
