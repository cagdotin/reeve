import { Effect, Match, Schema } from "effect";
import { catalog } from "@reeve/contract/catalog";
import type { OperationName } from "@reeve/contract/catalog";
import { addMonths } from "@reeve/contract/rules";
import * as fc from "fast-check";
import { THIS_MONTH } from "./world.ts";
import type { JsonRecord, World } from "./world.ts";
import { present } from "../helpers.ts";
import type { OperationFailure, Output } from "../helpers.ts";

export interface Pools {
  readonly accounts: string[];
  readonly categories: string[];
  readonly groups: string[];
  readonly payees: string[];
  readonly transactions: string[];
  readonly rules: string[];
  readonly schedules: string[];
  readonly system: string[];
}

export const emptyPools = (): Pools => ({
  accounts: [],
  categories: [],
  groups: [],
  payees: [],
  transactions: [],
  rules: [],
  schedules: [],
  system: [],
});

const remember = (pool: string[], id: string | null | undefined) => {
  if (id !== null && id !== undefined && !pool.includes(id)) {
    pool.push(id);
  }
};

const pick = (pool: readonly string[], ref: number) =>
  pool.length === 0 ? "nothing-here" : present(pool[ref % pool.length]);

const pickOther = (pool: readonly string[], ref: number, other: string) => {
  const chosen = pick(pool, ref);
  return chosen === other ? pick(pool, ref + 1) : chosen;
};

const pickAll = (pool: readonly string[], refs: readonly number[]) =>
  refs.map((ref) => pick(pool, ref));

const pickOrMissing = (pool: readonly string[], ref: number) =>
  ref % 5 === 4 ? "never-was" : pick(pool, ref);

const given = (values: Readonly<Record<string, Schema.Json | undefined>>): JsonRecord => {
  const kept: Record<string, Schema.Json> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      kept[key] = value;
    }
  }
  return kept;
};

const pickIfGiven = (pool: readonly string[], ref: number | undefined) =>
  ref === undefined ? undefined : pick(pool, ref);

const ref = fc.nat({ max: 63 });

const halfTheTimeAbsent = <A>(arbitrary: fc.Arbitrary<A>) =>
  fc.option(arbitrary, { nil: undefined, freq: 2 });

const refs = fc.array(ref, { minLength: 1, maxLength: 3 });

const flag = fc.boolean();

const label = fc.constantFrom<string>("Rewe", "Aldi", "Shell", "Rent", "Broker");

const text = fc.constantFrom("note", "coffee", "#tag");

const amount = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(-1000, -500, 500, 1000) },
  { weight: 1, arbitrary: fc.integer({ min: -50_000, max: 50_000 }) },
);

const positive = fc.oneof(fc.constantFrom(500, 1000), fc.integer({ min: 0, max: 50_000 }));

const pad = (value: number) => String(value).padStart(2, "0");

const month = fc.integer({ min: -3, max: 3 }).map((offset) => addMonths(THIS_MONTH, offset));

const date = fc
  .tuple(month, fc.integer({ min: 1, max: 28 }))
  .map(([at, day]) => `${at}-${pad(day)}`);

const line = fc.oneof(
  { weight: 1, arbitrary: fc.constant({ to: "nothing" as const }) },
  { weight: 3, arbitrary: fc.record({ to: fc.constant("category" as const), category: ref }) },
  {
    weight: 2,
    arbitrary: fc.record({
      to: fc.constant("transfer" as const),
      account: ref,
      category: halfTheTimeAbsent(ref),
    }),
  },
);

type Line = typeof line extends fc.Arbitrary<infer A> ? A : never;

const lineInput = (pools: Pools, each: Line, from: string): JsonRecord => {
  if (each.to === "category") {
    return { category: categoryOrNowAndThenASystemAccount(pools, each.category) };
  }
  if (each.to === "transfer") {
    return given({
      transferAccount: pickOther(pools.accounts, each.account, from),
      category: categoryIfGiven(pools, each.category),
    });
  }
  return {};
};

const categoryOrNowAndThenASystemAccount = (pools: Pools, at: number) =>
  at % 8 === 7 && pools.system.length > 0 ? pick(pools.system, at) : pick(pools.categories, at);

const categoryIfGiven = (pools: Pools, at: number | undefined) =>
  at === undefined ? undefined : categoryOrNowAndThenASystemAccount(pools, at);

const splits = fc.array(fc.record({ amount, line }), { minLength: 2, maxLength: 3 });

type Splits = typeof splits extends fc.Arbitrary<infer A> ? A : never;

const splitsInput = (pools: Pools, lines: Splits, from: string) =>
  lines.map((each) => ({ amount: each.amount, ...lineInput(pools, each.line, from) }));

const total = (lines: Splits) => lines.reduce((sum, each) => sum + each.amount, 0);

const ledgerAccount = (pools: Pools, at: number) =>
  pick([...pools.accounts, ...pools.categories, ...pools.system], at);

const ABSENT = undefined;

const postingLines = fc.array(
  fc.record({
    account: ref,
    amount,
    category: fc.oneof(
      { weight: 6, arbitrary: fc.constant(ABSENT) },
      { weight: 1, arbitrary: ref },
    ),
    cleared: flag,
  }),
  { minLength: 2, maxLength: 4 },
);

type PostingLines = typeof postingLines extends fc.Arbitrary<infer A> ? A : never;

const balancedPostings = (pools: Pools, lines: PostingLines, unbalanced = 0) => {
  const rest = lines.slice(1).reduce((sum, each) => sum + each.amount, 0);
  return lines.map((each, index) =>
    given({
      account: ledgerAccount(pools, each.account),
      amount: (index === 0 ? -rest : each.amount) + (index === 0 ? unbalanced : 0),
      cleared: each.cleared,
      category: categoryIfGiven(pools, each.category),
    }),
  );
};

const condition = fc.oneof(
  fc.record({
    field: fc.constantFrom("payee", "category", "account"),
    op: fc.constantFrom("is", "isNot"),
    ref,
  }),
  fc.record({
    field: fc.constantFrom("payee", "category", "account"),
    op: fc.constantFrom("oneOf", "notOneOf"),
    refs,
  }),
  fc.record({ field: fc.constant("category_group"), op: fc.constant("is"), ref }),
  fc.record({ field: fc.constant("amount"), op: fc.constantFrom("lt", "gt"), value: amount }),
  fc.record({ field: fc.constant("notes"), op: fc.constant("contains"), value: text }),
  fc.record({
    field: fc.constantFrom("cleared", "reconciled"),
    op: fc.constant("is"),
    value: flag,
  }),
);

type Condition = typeof condition extends fc.Arbitrary<infer A> ? A : never;

const poolOf = (pools: Pools, field: string): readonly string[] =>
  new Map([
    ["payee", pools.payees],
    ["category", pools.categories],
    ["category_group", pools.groups],
  ]).get(field) ?? pools.accounts;

const conditionInput = (pools: Pools, each: Condition): JsonRecord => {
  const { field, op } = each;
  if ("ref" in each) {
    return { field, op, value: pick(poolOf(pools, field), each.ref) };
  }
  if ("refs" in each) {
    return { field, op, value: pickAll(poolOf(pools, field), each.refs) };
  }
  return { field, op, value: each.value };
};

const action = fc.oneof(
  { weight: 4, arbitrary: fc.record({ set: fc.constant("category"), ref }) },
  { weight: 2, arbitrary: fc.record({ set: fc.constantFrom("payee", "account"), ref }) },
  { weight: 1, arbitrary: fc.record({ set: fc.constant("notes"), value: text }) },
  { weight: 1, arbitrary: fc.record({ set: fc.constant("amount"), value: amount }) },
  { weight: 1, arbitrary: fc.record({ set: fc.constant("cleared"), value: flag }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("append-notes" as const), value: text }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("delete-transaction" as const) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("split" as const), ref }) },
);

type Action = typeof action extends fc.Arbitrary<infer A> ? A : never;

const actionInputs = (pools: Pools, each: Action): JsonRecord[] => {
  if ("set" in each) {
    const value = "ref" in each ? pick(poolOf(pools, each.set), each.ref) : each.value;
    return [{ op: "set", field: each.set, value }];
  }
  if (each.op === "append-notes") {
    return [{ op: each.op, value: each.value }];
  }
  if (each.op === "delete-transaction") {
    return [{ op: each.op }];
  }
  return [
    { op: "set-split-amount", splitIndex: 1, method: "remainder" },
    {
      op: "set",
      field: "category",
      splitIndex: 1,
      value: pick(pools.categories, each.ref),
    },
  ];
};

const rulePart = fc.record({
  conditions: fc.array(condition, { minLength: 1, maxLength: 2 }),
  actions: fc.array(action, { minLength: 1, maxLength: 2 }),
  conditionsOp: fc.constantFrom("and", "or"),
});

type RulePart = typeof rulePart extends fc.Arbitrary<infer A> ? A : never;

const ruleInput = (pools: Pools, rule: RulePart): JsonRecord => ({
  conditions: rule.conditions.map((each) => conditionInput(pools, each)),
  actions: rule.actions.flatMap((each) => actionInputs(pools, each)),
  conditionsOp: rule.conditionsOp,
});

export interface Context {
  readonly world: World;
  readonly pools: Pools;
}

const MadeRow = Schema.Struct({
  id: Schema.String,
  payeeId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  ruleId: Schema.optionalKey(Schema.String),
});

type Made = typeof MadeRow.Type;

export const madeRows = Schema.decodeUnknownSync(Schema.Array(MadeRow));

type DrawnInput = JsonRecord | Effect.Effect<JsonRecord, OperationFailure>;

type Remember = (made: Made, pools: Pools) => void;

interface StepKind<A> {
  readonly weight: number;
  readonly draw: fc.Arbitrary<A>;
  readonly input: (args: A, context: Context) => DrawnInput;
  readonly made?: Remember;
}

export interface Step {
  readonly op: OperationName;
  readonly input: (context: Context) => DrawnInput;
  readonly made: Remember | undefined;
  readonly [fc.toStringMethod]: () => string;
}

const kind = <Op extends OperationName, A>(op: Op, { weight, draw, input, made }: StepKind<A>) => {
  const of = (args: A): Step => ({
    op,
    input: (context) => input(args, context),
    made,
    [fc.toStringMethod]: () => fc.stringify({ op, args }),
  });
  return { op, of, steps: { weight, arbitrary: draw.map(of) } };
};

const madeTransaction = (made: Made, pools: Pools) => {
  remember(pools.transactions, made.id);
  remember(pools.payees, made.payeeId);
};

type Transaction = Output<"get_transaction">;

const sidesOf = (tx: Transaction, pools: Pools): string[] =>
  tx.postings.map((posting) => posting.accountId).filter((id) => pools.accounts.includes(id));

const readTransaction = ({ world }: Context, id: string): Effect.Effect<Transaction | null> =>
  world.call("get_transaction", { id }).pipe(Effect.orElseSucceed(() => null));

export const allTransactions = Effect.fnUntraced(function* allTransactions({
  world,
  pools,
}: Context) {
  const { rows } = yield* world.call("list_transactions", { limit: 100_000 });
  for (const row of rows) {
    remember(pools.transactions, row.transactionId);
  }
});

const mergeableTwinsFrom = Effect.fnUntraced(function* mergeableTwinsFrom(
  context: Context,
  from: number,
) {
  const { accounts, transactions } = context.pools;
  const firstWith = new Map<string, string>();
  for (const [index] of transactions.entries()) {
    const id = present(transactions[(from + index) % transactions.length]);
    const tx = yield* readTransaction(context, id);
    for (const posting of tx?.postings ?? []) {
      if (!accounts.includes(posting.accountId)) {
        continue;
      }
      const key = `${posting.accountId}:${posting.amount}`;
      const twin = firstWith.get(key);
      if (twin !== undefined && twin !== id) {
        return { keep: twin, drop: id };
      }
      firstWith.set(key, id);
    }
  }
  return null;
});

const MARKED_TRANSFER_POOL_INDICES = [4, 5] as const;

const COPIES = 6;

const BOTH_RECONCILED = 0;

const markedTransfer = fc.constantFrom(...MARKED_TRANSFER_POOL_INDICES);

const edit = fc.oneof(
  { weight: 3, arbitrary: fc.record({ edit: fc.constant("amount" as const), amount }) },
  {
    weight: 3,
    arbitrary: fc.record({
      edit: fc.constant("category" as const),
      category: fc.option(ref, { nil: null, freq: 2 }),
    }),
  },
  { weight: 3, arbitrary: fc.record({ edit: fc.constant("cleared" as const), cleared: flag }) },
  { weight: 2, arbitrary: fc.record({ edit: fc.constant("transfer" as const), account: ref }) },
  { weight: 2, arbitrary: fc.record({ edit: fc.constant("splits" as const), splits }) },
  { weight: 2, arbitrary: fc.record({ edit: fc.constant("postings" as const), postingLines }) },
  {
    weight: 2,
    arbitrary: fc.record({
      edit: fc.constant("same-postings" as const),
      shift: fc.constantFrom(0, 0, 100),
      memo: fc.option(text, { nil: undefined }),
    }),
  },
  { weight: 4, arbitrary: fc.constant({ edit: "no-postings" as const }) },
  { weight: 2, arbitrary: fc.constant({ edit: "one-posting" as const }) },
  {
    weight: 2,
    arbitrary: fc.record({
      edit: fc.constant("header" as const),
      date: fc.option(date, { nil: undefined }),
      payee: fc.option(label, { nil: undefined }),
      notes: fc.option(text, { nil: undefined }),
    }),
  },
);

type Edit = typeof edit extends fc.Arbitrary<infer A> ? A : never;

const postingInput = ({
  accountId,
  amount: size,
  categoryId,
}: Transaction["postings"][number]) => ({
  account: accountId,
  amount: size,
  category: categoryId ?? undefined,
});

const shiftBetweenEnds = (shift: number, index: number, count: number) => {
  if (index === 0) {
    return shift;
  }
  return index === count - 1 ? -shift : 0;
};

const editInput = (each: Edit, pools: Pools, tx: Transaction | null, side: string): JsonRecord => {
  const current = tx?.postings ?? [];
  return Match.value(each).pipe(
    Match.discriminatorsExhaustive("edit")({
      amount: (own): JsonRecord => ({ account: side, amount: own.amount }),
      category: (own): JsonRecord => ({
        account: side,
        category:
          own.category === null ? null : categoryOrNowAndThenASystemAccount(pools, own.category),
      }),
      cleared: (own): JsonRecord => ({ account: side, cleared: own.cleared }),
      transfer: (own): JsonRecord => ({
        account: side,
        transferAccount: pickOther(pools.accounts, own.account, side),
      }),
      splits: (own): JsonRecord => ({
        account: side,
        amount: total(own.splits),
        splits: splitsInput(pools, own.splits, side),
      }),
      postings: (own): JsonRecord => ({ postings: balancedPostings(pools, own.postingLines) }),
      "same-postings": (own): JsonRecord => ({
        postings: current.map((posting, index) =>
          given({
            ...postingInput(posting),
            memo: own.memo,
            amount: posting.amount + shiftBetweenEnds(own.shift, index, current.length),
          }),
        ),
      }),
      "no-postings": (): JsonRecord => ({ postings: [] }),
      "one-posting": (): JsonRecord => ({
        postings: current.slice(0, 1).map((posting) => given(postingInput(posting))),
      }),
      header: (own): JsonRecord => given({ date: own.date, payee: own.payee, notes: own.notes }),
    }),
  );
};

const NOTED = ["account", "category", "group", "month"] as const;

const notedId = (pools: Pools, on: (typeof NOTED)[number], at: number) => {
  if (on === "month") {
    return `budget-${THIS_MONTH}`;
  }
  const pooled = { account: pools.accounts, category: pools.categories, group: pools.groups };
  return pickOrMissing(pooled[on], at);
};

const applied = fc.oneof(
  fc.record({ all: fc.constant(true) }),
  fc.record({ at: ref }),
  fc.record({ transactions: refs }),
  fc.record({ rule: rulePart }),
  fc.record({ deleting: condition }),
);

type Applied = typeof applied extends fc.Arbitrary<infer A> ? A : never;

const appliedInput = (pools: Pools, args: Applied): JsonRecord => {
  if ("all" in args) {
    return { conditions: [] };
  }
  if ("at" in args) {
    return { rule: pick(pools.rules, args.at) };
  }
  if ("transactions" in args) {
    return { ids: pickAll(pools.transactions, args.transactions) };
  }
  return "deleting" in args
    ? {
        conditions: [conditionInput(pools, args.deleting)],
        actions: [{ op: "delete-transaction" }],
      }
    : ruleInput(pools, args.rule);
};

export const STEP_KINDS = {
  create_account: kind("create_account", {
    weight: 3,
    draw: fc.record({
      name: label,
      type: fc.constantFrom("asset" as const, "liability" as const),
      onBudget: flag,
      balance: fc.oneof(fc.constant(0), amount),
      date,
    }),
    input: (args) => args,
    made: (result, pools) => {
      remember(pools.accounts, result.id);
    },
  }),
  update_account: kind("update_account", {
    weight: 2,
    draw: fc.record({ account: ref, onBudget: flag }),
    input: ({ account, onBudget }, { pools }) => ({ id: pick(pools.accounts, account), onBudget }),
  }),
  move_account: kind("move_account", {
    weight: 1,
    draw: fc.record({ account: ref, before: fc.option(ref, { nil: null, freq: 2 }) }),
    input: ({ account, before }, { pools }) => ({
      id: pick(pools.accounts, account),
      before: before === null ? null : pick(pools.accounts, before),
    }),
  }),
  close_account: kind("close_account", {
    weight: 2,
    draw: fc.record({
      account: ref,
      into: fc.constantFrom("nothing", "account", "category"),
      target: ref,
    }),
    input: ({ account, into, target }, { pools }) =>
      given({
        id: pick(pools.accounts, account),
        transferAccount: into === "account" ? pick(pools.accounts, target) : undefined,
        category: into === "category" ? pick(pools.categories, target) : undefined,
      }),
  }),
  reopen_account: kind("reopen_account", {
    weight: 1,
    draw: ref,
    input: (account, { pools }) => ({ id: pick(pools.accounts, account) }),
  }),
  delete_account: kind("delete_account", {
    weight: 2,
    draw: ref,
    input: (account, { pools }) => ({ id: pick(pools.accounts, account) }),
  }),
  reconcile_account: kind("reconcile_account", {
    weight: 5,
    draw: fc.record({
      account: ref,
      off: fc.oneof(fc.constant(0), fc.constant(0), amount),
      adjust: flag,
    }),
    input: Effect.fnUntraced(function* input({ account, off, adjust }, { world, pools }) {
      const id = pick(pools.accounts, account);
      const accounts = yield* world.call("list_accounts", { closed: true });
      const cleared = accounts.find((each) => each.id === id)?.cleared ?? 0;
      return { id, balance: cleared + off, adjust };
    }),
  }),

  create_category_group: kind("create_category_group", {
    weight: 1,
    draw: fc.record({ name: label, isIncome: flag }),
    input: (args) => args,
    made: (result, pools) => {
      remember(pools.groups, result.id);
    },
  }),
  delete_category_group: kind("delete_category_group", {
    weight: 1,
    draw: fc.record({ group: ref, transfer: halfTheTimeAbsent(ref) }),
    input: ({ group, transfer }, { pools }) =>
      given({
        id: pick(pools.groups, group),
        transferCategory: pickIfGiven(pools.categories, transfer),
      }),
  }),
  create_category: kind("create_category", {
    weight: 2,
    draw: fc.record({ name: label, group: ref, parent: halfTheTimeAbsent(ref) }),
    input: ({ name, group, parent }, { pools }) =>
      parent === undefined
        ? { name, groupId: pick(pools.groups, group) }
        : { name, parent: pick(pools.categories, parent) },
    made: (result, pools) => {
      remember(pools.categories, result.id);
    },
  }),
  update_category: kind("update_category", {
    weight: 1,
    draw: fc.record({ category: ref, hidden: flag }),
    input: ({ category, hidden }, { pools }) => ({
      id: pick(pools.categories, category),
      hidden,
    }),
  }),
  move_category: kind("move_category", {
    weight: 1,
    draw: fc.record({
      category: ref,
      group: halfTheTimeAbsent(ref),
      parent: halfTheTimeAbsent(ref),
    }),
    input: ({ category, group, parent }, { pools }) =>
      given({
        id: pick(pools.categories, category),
        groupId: pickIfGiven(pools.groups, group),
        parent: pickIfGiven(pools.categories, parent),
      }),
  }),
  delete_category: kind("delete_category", {
    weight: 2,
    draw: fc.record({ category: ref, transfer: halfTheTimeAbsent(ref) }),
    input: ({ category, transfer }, { pools }) =>
      given({
        id: pick(pools.categories, category),
        transferCategory: pickIfGiven(pools.categories, transfer),
      }),
  }),

  create_payee: kind("create_payee", {
    weight: 1,
    draw: label,
    input: (name) => ({ name }),
    made: (result, pools) => {
      remember(pools.payees, result.id);
    },
  }),
  update_payee: kind("update_payee", {
    weight: 1,
    draw: fc.record({ payee: ref, learnCategories: flag }),
    input: ({ payee, learnCategories }, { pools }) => ({
      id: pick(pools.payees, payee),
      learnCategories,
    }),
  }),
  merge_payees: kind("merge_payees", {
    weight: 2,
    draw: fc.record({ target: ref, merge: refs }),
    input: ({ target, merge }, { pools }) => ({
      target: pick(pools.payees, target),
      merge: pickAll(pools.payees, merge),
    }),
  }),
  delete_payees: kind("delete_payees", {
    weight: 2,
    draw: refs,
    input: (payees, { pools }) => ({ ids: pickAll(pools.payees, payees) }),
  }),

  create_transaction: kind("create_transaction", {
    weight: 12,
    draw: fc.record({
      date,
      account: ref,
      payee: fc.option(label, { nil: undefined }),
      cleared: flag,
      entry: fc.oneof(
        { weight: 4, arbitrary: fc.record({ amount, line }) },
        { weight: 1, arbitrary: fc.record({ splits }) },
        { weight: 1, arbitrary: fc.record({ amount, crossing: ref }) },
      ),
    }),
    input: ({ date: day, account, payee, cleared, entry }, { pools }) => {
      if ("crossing" in entry) {
        return given({
          date: day,
          account: pools.accounts[0],
          amount: entry.amount,
          cleared,
          payee,
          transferAccount: pools.accounts[1],
          category:
            entry.crossing % 4 === 3
              ? pick(pools.system, entry.crossing)
              : pick(pools.categories, entry.crossing),
        });
      }
      const from = pick(pools.accounts, account);
      return given({
        date: day,
        account: from,
        cleared,
        payee,
        ...("splits" in entry
          ? { amount: total(entry.splits), splits: splitsInput(pools, entry.splits, from) }
          : { amount: entry.amount, ...lineInput(pools, entry.line, from) }),
      });
    },
    made: madeTransaction,
  }),
  create_journal_entry: kind("create_journal_entry", {
    weight: 3,
    draw: fc.record({
      date,
      payee: fc.option(label, { nil: undefined }),
      postingLines,
      unbalanced: fc.constantFrom(0, 0, 0, 0, 1),
    }),
    input: ({ date: day, payee, postingLines: lines, unbalanced }, { pools }) =>
      given({
        date: day,
        payee,
        postings: balancedPostings(pools, lines, unbalanced),
      }),
    made: madeTransaction,
  }),
  update_transaction: kind("update_transaction", {
    weight: 10,
    draw: fc.record({
      transaction: fc.oneof(
        { weight: 3, arbitrary: ref },
        { weight: 1, arbitrary: markedTransfer },
      ),
      side: ref,
      edit,
    }),
    input: Effect.fnUntraced(function* input({ transaction, side, edit: each }, context) {
      const id = pick(context.pools.transactions, transaction);
      const tx = yield* readTransaction(context, id);
      const sides = tx === null ? [] : sidesOf(tx, context.pools);
      return { id, ...editInput(each, context.pools, tx, pick(sides, side)) };
    }),
  }),
  update_transactions: kind("update_transactions", {
    weight: 2,
    draw: fc.record({
      transactions: refs,
      account: ref,
      change: fc.oneof(
        fc.record({ cleared: flag }),
        fc.record({ notes: text }),
        fc.record({ payee: label }),
        fc.record({ category: ref }),
      ),
    }),
    input: ({ transactions, account, change }, { pools }) => ({
      ids: pickAll(pools.transactions, transactions),
      account: pick(pools.accounts, account),
      ...("category" in change
        ? { category: categoryOrNowAndThenASystemAccount(pools, change.category) }
        : change),
    }),
  }),
  delete_transactions: kind("delete_transactions", {
    weight: 4,
    draw: fc.record({ transactions: refs, confirmReconciled: fc.option(flag, { nil: undefined }) }),
    input: ({ transactions, confirmReconciled }, { pools }) =>
      given({ ids: pickAll(pools.transactions, transactions), confirmReconciled }),
  }),
  duplicate_transactions: kind("duplicate_transactions", {
    weight: 3,
    draw: refs,
    input: (transactions, { pools }) => ({ ids: pickAll(pools.transactions, transactions) }),
    made: (result, pools) => {
      remember(pools.transactions, result.id);
    },
  }),
  merge_transactions: kind("merge_transactions", {
    weight: 5,
    draw: fc.record({
      keep: fc.oneof(
        { weight: 3, arbitrary: ref },
        { weight: 1, arbitrary: fc.constantFrom(COPIES, BOTH_RECONCILED) },
      ),
      drop: ref,
      twin: fc.constantFrom(true, true, true, false),
    }),
    input: Effect.fnUntraced(function* input({ keep, drop, twin }, context) {
      const { pools } = context;
      const twins = twin ? yield* mergeableTwinsFrom(context, keep) : null;
      if (twins !== null) {
        return twins;
      }
      const kept = pick(pools.transactions, keep);
      return { keep: kept, drop: pickOther(pools.transactions, drop, kept) };
    }),
  }),

  set_budget: kind("set_budget", {
    weight: 4,
    draw: fc.record({ month, category: ref, amount: positive }),
    input: ({ category, ...args }, { pools }) => ({
      ...args,
      category: pick(pools.categories, category),
    }),
  }),
  move_budget: kind("move_budget", {
    weight: 2,
    draw: fc.record({
      month,
      from: fc.option(ref, { nil: null, freq: 2 }),
      to: fc.option(ref, { nil: null, freq: 2 }),
      amount: positive,
    }),
    input: ({ month: at, from, to, amount: size }, { pools }) => ({
      month: at,
      from: from === null ? "to-budget" : pickOrMissing(pools.categories, from),
      to: to === null ? "to-budget" : pickOrMissing(pools.categories, to),
      amount: size,
    }),
  }),
  hold_for_next_month: kind("hold_for_next_month", {
    weight: 2,
    draw: fc.record({ month, amount: positive }),
    input: (args) => args,
  }),
  reset_hold: kind("reset_hold", {
    weight: 1,
    draw: fc.record({ month }),
    input: (args) => args,
  }),
  set_carryover: kind("set_carryover", {
    weight: 2,
    draw: fc.record({ month, category: ref, carryover: flag }),
    input: ({ category, ...args }, { pools }) => ({
      ...args,
      category: pick(pools.categories, category),
    }),
  }),
  cover_overspending: kind("cover_overspending", {
    weight: 1,
    draw: fc.record({ month, category: ref, from: fc.option(ref, { nil: null, freq: 2 }) }),
    input: ({ month: at, category, from }, { pools }) => ({
      month: at,
      category: pick(pools.categories, category),
      from: from === null ? "to-budget" : pick(pools.categories, from),
    }),
  }),
  cover_overbudgeted: kind("cover_overbudgeted", {
    weight: 1,
    draw: fc.record({ month, category: ref }),
    input: ({ month: at, category }, { pools }) => ({
      month: at,
      category: pick(pools.categories, category),
    }),
  }),
  apply_budget_action: kind("apply_budget_action", {
    weight: 1,
    draw: fc.record({
      month,
      action: fc.constantFrom("copy-last", "set-zero", "average-3", "set-to-spent"),
      category: halfTheTimeAbsent(ref),
    }),
    input: ({ category, ...args }, { pools }) =>
      given({ ...args, category: pickIfGiven(pools.categories, category) }),
  }),
  set_note: kind("set_note", {
    weight: 3,
    draw: fc.record({
      on: fc.constantFrom(...NOTED),
      at: ref,
      text,
    }),
    input: ({ on, at, text: note }, { pools }) => ({
      id: notedId(pools, on, at),
      note,
    }),
  }),

  create_rule: kind("create_rule", {
    weight: 4,
    draw: fc.record({ rule: rulePart, recategorize: flag }),
    input: ({ rule, recategorize }, { pools }) => ({ ...ruleInput(pools, rule), recategorize }),
    made: (result, pools) => {
      remember(pools.rules, result.id);
    },
  }),
  update_rule: kind("update_rule", {
    weight: 1,
    draw: fc.record({ at: ref, rule: rulePart }),
    input: ({ at, rule }, { pools }) => ({ id: pick(pools.rules, at), ...ruleInput(pools, rule) }),
  }),
  delete_rules: kind("delete_rules", {
    weight: 2,
    draw: refs,
    input: (rules, { pools }) => ({ ids: pickAll(pools.rules, rules) }),
  }),
  apply_rules: kind("apply_rules", {
    weight: 3,
    draw: applied,
    input: (args, { pools }) => appliedInput(pools, args),
  }),

  update_category_group: kind("update_category_group", {
    weight: 1,
    draw: fc.record({ group: ref, hidden: flag }),
    input: ({ group, hidden }, { pools }) => ({ id: pick(pools.groups, group), hidden }),
  }),
  move_category_group: kind("move_category_group", {
    weight: 1,
    draw: fc.record({ group: ref, before: fc.option(ref, { nil: null, freq: 2 }) }),
    input: ({ group, before }, { pools }) => ({
      id: pick(pools.groups, group),
      before: before === null ? null : pick(pools.groups, before),
    }),
  }),
  create_payee_rename_rule: kind("create_payee_rename_rule", {
    weight: 1,
    draw: fc.record({ to: ref, from: text }),
    input: ({ to, from }, { pools }) => ({ to: pick(pools.payees, to), fromNames: [from] }),
    made: (result, pools) => {
      remember(pools.rules, result.id);
    },
  }),

  create_schedule: kind("create_schedule", {
    weight: 3,
    draw: fc.record({
      payee: halfTheTimeAbsent(label),
      account: ref,
      amount,
      date,
      category: halfTheTimeAbsent(ref),
      postsTransaction: flag,
    }),
    input: ({ payee, account, category, ...args }, { pools }) =>
      given({
        ...args,
        account: pick(pools.accounts, account),
        payee,
        category: pickIfGiven(pools.categories, category),
      }),
    made: (result, pools) => {
      remember(pools.schedules, result.id);
      remember(pools.rules, result.ruleId);
    },
  }),
  update_schedule: kind("update_schedule", {
    weight: 1,
    draw: fc.record({ at: ref, amount: halfTheTimeAbsent(amount), date: halfTheTimeAbsent(date) }),
    input: ({ at, amount: size, date: day }, { pools }) =>
      given({ id: pick(pools.schedules, at), amount: size, date: day }),
  }),
  delete_schedule: kind("delete_schedule", {
    weight: 2,
    draw: ref,
    input: (at, { pools }) => ({ id: pick(pools.schedules, at) }),
  }),
  skip_schedule_date: kind("skip_schedule_date", {
    weight: 1,
    draw: ref,
    input: (at, { pools }) => ({ id: pick(pools.schedules, at) }),
  }),
  post_schedule_transaction: kind("post_schedule_transaction", {
    weight: 3,
    draw: fc.record({ at: ref, today: flag }),
    input: ({ at, today }, { pools }) => ({ id: pick(pools.schedules, at), today }),
    made: madeTransaction,
  }),
  complete_schedule: kind("complete_schedule", {
    weight: 1,
    draw: ref,
    input: (at, { pools }) => ({ id: pick(pools.schedules, at) }),
  }),
  restore_schedule: kind("restore_schedule", {
    weight: 1,
    draw: ref,
    input: (at, { pools }) => ({ id: pick(pools.schedules, at) }),
  }),
  run_schedules: kind("run_schedules", { weight: 1, draw: fc.constant({}), input: () => ({}) }),

  import_transactions: kind("import_transactions", {
    weight: 3,
    draw: fc.record({
      account: ref,
      reconcile: flag,
      rows: fc.array(
        fc.record({
          date,
          amount,
          payee: halfTheTimeAbsent(label),
          importedId: halfTheTimeAbsent(fc.constantFrom("bank-1", "bank-2", "bank-3")),
          cleared: flag,
        }),
        { minLength: 1, maxLength: 3 },
      ),
    }),
    input: ({ account, reconcile, rows }, { pools }) => ({
      account: pick(pools.accounts, account),
      reconcile,
      rows: rows.map(given),
    }),
  }),

  undo: kind("undo", { weight: 5, draw: fc.constant({}), input: () => ({}) }),
  redo: kind("redo", { weight: 3, draw: fc.constant({}), input: () => ({}) }),
} satisfies { readonly [Op in OperationName]?: { readonly op: Op } };

export const CATEGORIZE = kind("categorize_transactions", {
  weight: 2,
  draw: fc.array(
    fc.record({ transaction: ref, category: fc.option(ref, { nil: null, freq: 4 }) }),
    { minLength: 1, maxLength: 3 },
  ),
  input: (pairs, { pools }) => ({
    transactions: pairs.map(({ transaction, category }) => ({
      id: pick(pools.transactions, transaction),
      category: category === null ? null : categoryOrNowAndThenASystemAccount(pools, category),
    })),
  }),
});

export const refreshTransactionsAfter: ReadonlySet<string> = new Set([
  "reconcile_account",
  "close_account",
  "apply_rules",
  "import_transactions",
  "run_schedules",
  "undo",
  "redo",
]);

export const stepArbitrary: fc.Arbitrary<Step> = fc.oneof(
  ...Object.values(STEP_KINDS).map((each) => each.steps),
);

const { of: createAccount } = STEP_KINDS.create_account;

const { of: createPayee } = STEP_KINDS.create_payee;

const { of: createRule } = STEP_KINDS.create_rule;

const { of: createTransaction } = STEP_KINDS.create_transaction;

const { of: createSchedule } = STEP_KINDS.create_schedule;

const { of: postSchedule } = STEP_KINDS.post_schedule_transaction;

const { of: reconcileAccount } = STEP_KINDS.reconcile_account;

const { of: updateTransaction } = STEP_KINDS.update_transaction;

const { of: setNote } = STEP_KINDS.set_note;

const markedTransferSteps = (size: number, pooledAt: number) => [
  createTransaction({
    date: "2026-06-04",
    account: 0,
    payee: undefined,
    cleared: false,
    entry: { amount: size, line: { to: "transfer", account: 1, category: 1 } },
  }),
  updateTransaction({
    transaction: pooledAt,
    side: 1,
    edit: { edit: "cleared", cleared: true },
  }),
];

export const SETUP: readonly Step[] = [
  createAccount({
    name: "Checking",
    type: "asset",
    onBudget: true,
    balance: 100_000,
    date: "2026-05-01",
  }),
  createAccount({
    name: "Savings",
    type: "asset",
    onBudget: false,
    balance: 50_000,
    date: "2026-05-01",
  }),
  createAccount({
    name: "Card",
    type: "liability",
    onBudget: true,
    balance: 0,
    date: "2026-05-01",
  }),
  createPayee("Rewe"),
  createPayee("Aldi"),
  createRule({
    rule: {
      conditions: [{ field: "payee", op: "is", ref: 0 }],
      actions: [{ set: "category", ref: 1 }],
      conditionsOp: "and",
    },
    recategorize: false,
  }),
  createTransaction({
    date: "2026-06-01",
    account: 0,
    payee: undefined,
    cleared: true,
    entry: { amount: -1000, line: { to: "nothing" } },
  }),
  createTransaction({
    date: "2026-06-02",
    account: 0,
    payee: "Aldi",
    cleared: true,
    entry: { amount: -500, line: { to: "category", category: 0 } },
  }),
  createTransaction({
    date: "2026-06-03",
    account: 0,
    payee: undefined,
    cleared: true,
    entry: { amount: -1000, line: { to: "transfer", account: 1, category: 0 } },
  }),
  reconcileAccount({ account: 0, off: 0, adjust: false }),
  createSchedule({
    payee: "Rent",
    account: 0,
    amount: -1000,
    date: "2026-06-01",
    category: 2,
    postsTransaction: false,
  }),
  postSchedule({ at: 0, today: false }),
  ...markedTransferSteps(-2000, MARKED_TRANSFER_POOL_INDICES[0]),
  reconcileAccount({ account: 1, off: 0, adjust: false }),
  ...markedTransferSteps(-3000, MARKED_TRANSFER_POOL_INDICES[1]),
  createTransaction({
    date: "2026-06-05",
    account: 0,
    payee: undefined,
    cleared: false,
    entry: { amount: -700, line: { to: "nothing" } },
  }),
  createTransaction({
    date: "2026-06-05",
    account: 0,
    payee: undefined,
    cleared: false,
    entry: { amount: -700, line: { to: "category", category: 2 } },
  }),
  ...[0, 1].map(() =>
    createTransaction({
      date: "2026-06-06",
      account: 0,
      payee: "Aldi",
      cleared: false,
      entry: { amount: -500, line: { to: "category", category: 0 } },
    }),
  ),
  createRule({
    rule: {
      conditions: [{ field: "payee", op: "isNot", ref: 1 }],
      actions: [{ set: "category", ref: 3 }],
      conditionsOp: "and",
    },
    recategorize: false,
  }),
  createAccount({ name: "Empty", type: "asset", onBudget: true, balance: 0, date: "2026-05-01" }),
  createRule({
    rule: {
      conditions: [{ field: "account", op: "is", ref: 3 }],
      actions: [{ set: "notes", value: "note" }],
      conditionsOp: "and",
    },
    recategorize: false,
  }),
  setNote({ on: "account", at: 3, text: "note" }),
];

const writes = Object.entries(catalog).flatMap(([name, operation]) =>
  operation.readonly ? [] : [name],
);

export const coverage = () => {
  const generated = new Set<string>(Object.keys(STEP_KINDS));
  return {
    writes,
    covered: writes.filter((name) => generated.has(name)),
    notCovered: writes.filter((name) => !generated.has(name)),
    notWrites: [...generated].filter((name) => !writes.includes(name)),
  };
};
