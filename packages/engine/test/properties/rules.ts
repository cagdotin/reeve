import { Effect, Predicate, Schema } from "effect";
import { addMonths, monthRange } from "@reeve/contract/rules";
import type { Transaction } from "@reeve/contract";
import { sql } from "drizzle-orm";
import { BEYOND_UNDO, dumpDifference, dumpedRows } from "./world.ts";
import type { Dump, JsonRecord, World } from "./world.ts";
import { present, envelopeOf } from "../helpers.ts";

export class RuleBroken extends Schema.TaggedError<RuleBroken, { readonly brand: unique symbol }>()(
  "RuleBroken",
  { rule: Schema.String, detail: Schema.String },
) {
  override get message() {
    return `${this.rule}\n${this.detail}`;
  }
}

const Change = Schema.Struct({
  id: Schema.optionalKey(Schema.String),
  ids: Schema.optionalKey(Schema.Array(Schema.String)),
  account: Schema.optionalKey(Schema.String),
  transferAccount: Schema.optionalKey(Schema.String),
  category: Schema.optionalKey(Schema.NullOr(Schema.String)),
  cleared: Schema.optionalKey(Schema.Boolean),
  splits: Schema.optionalKey(Schema.Array(Schema.Json)),
  postings: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ account: Schema.String, cleared: Schema.optionalKey(Schema.Boolean) }),
    ),
  ),
  actions: Schema.optionalKey(
    Schema.Array(Schema.Struct({ op: Schema.String, field: Schema.optionalKey(Schema.String) })),
  ),
  confirmReconciled: Schema.optionalKey(Schema.Boolean),
  keep: Schema.optionalKey(Schema.String),
  drop: Schema.optionalKey(Schema.String),
  month: Schema.optionalKey(Schema.String),
  carryover: Schema.optionalKey(Schema.Boolean),
});

const decodeChange = Schema.decodeUnknownSync(Change);

export interface Write {
  readonly op: string;
  readonly input: typeof Change.Type;
  readonly said: string;
}

export const writeOf = (op: string, input: JsonRecord): Write => ({
  op,
  input: decodeChange(input),
  said: JSON.stringify(input),
});

const show = (rows: readonly object[]) => rows.map((row) => JSON.stringify(row)).join("\n");

export const transactionsBalance = (world: World) => {
  const broken = world.db.all<{ id: string; postings: number; total: number }>(
    `SELECT t.id, count(p.id) AS postings, coalesce(sum(p.amount), 0) AS total
     FROM transactions t LEFT JOIN postings p ON p.transaction_id = t.id
     GROUP BY t.id HAVING postings < 2 OR total != 0`,
  );

  if (broken.length > 0) {
    throw new RuleBroken({
      rule: "Rule 1: every transaction has 2+ postings and sums to zero",
      detail: show(broken),
    });
  }
};

const IN_BUDGET = `EXISTS (
  SELECT 1 FROM postings q JOIN accounts b ON b.id = q.account_id
  WHERE q.transaction_id = p.transaction_id AND b.on_budget = 1)`;

interface MonthAmount {
  readonly month: number;
  readonly amount: number;
}

const throughMonth = (rows: readonly MonthAmount[]) => (month: string) => {
  const at = Number(month.replace("-", ""));
  return rows.filter((row) => row.month <= at).reduce((sum, row) => sum + row.amount, 0);
};

export const everyCentHasAPlace = Effect.fnUntraced(function* everyCentHasAPlace(world: World) {
  const { budgetType, range } = yield* world.call("get_budget", { count: 1 });
  if (budgetType !== "envelope") {
    return;
  }
  const money = throughMonth(
    world.db.all<{ month: number; amount: number }>(
      `SELECT t.date / 100 AS month, sum(p.amount) AS amount
       FROM postings p JOIN transactions t ON t.id = p.transaction_id
       JOIN accounts a ON a.id = p.account_id WHERE a.on_budget = 1 GROUP BY month`,
    ),
  );

  const uncategorized = throughMonth(
    world.db.all<{ month: number; amount: number }>(
      `SELECT t.date / 100 AS month, -sum(p.amount) AS amount
       FROM postings p JOIN transactions t ON t.id = p.transaction_id
       JOIN accounts a ON a.id = p.account_id
       WHERE a.system = 'uncategorized' AND ${IN_BUDGET} GROUP BY month`,
    ),
  );
  const months = monthRange(range.start, range.end);
  for (let index = 0; index < months.length; index += 12) {
    const view = yield* world.call("get_budget", { month: present(months[index]), count: 12 });
    for (const each of view.months) {
      const { month } = each;
      const summary = envelopeOf(each);
      const places = summary.toBudget + summary.hold + summary.totalBalance + uncategorized(month);
      if (money(month) !== places) {
        throw new RuleBroken({
          rule: "Rule 2: on-budget money = To Budget + held + category balances + uncategorized",
          detail:
            `${month}: money ${money(month)}, places ${places}, ` +
            `uncategorized ${uncategorized(month)}, ${JSON.stringify(summary)}`,
        });
      }
    }
  }
});

export type Reconciled = ReadonlyMap<
  string,
  { readonly transaction: string; readonly account: string; readonly amount: number }
>;

export const reconciledPostings = (world: World): Reconciled =>
  new Map(
    world.db
      .all<{ id: string; transaction: string; account: string; amount: number }>(
        `SELECT id, transaction_id AS "transaction", account_id AS account, amount
         FROM postings WHERE reconciled = 1`,
      )
      .map(({ id, ...posting }) => [id, posting]),
  );

export const reconciledPostingsStay = (
  before: Reconciled,
  now: Reconciled,
  { op, input }: Write,
) => {
  const unchanged = (id: string) => {
    const [was, is] = [before.get(id), now.get(id)];
    return is !== undefined && is.account === was?.account && is.amount === was.amount;
  };
  const unclaimed = [...now].filter(([id]) => !before.has(id) || !unchanged(id));
  for (const [id, posting] of before) {
    if (unchanged(id)) {
      continue;
    }
    if (
      op === "delete_transactions" &&
      input.confirmReconciled === true &&
      input.ids?.includes(posting.transaction) === true
    ) {
      continue;
    }

    if (op === "merge_transactions" && posting.transaction === input.drop) {
      const heir = unclaimed.findIndex(
        ([, each]) =>
          each.transaction === input.keep &&
          each.account === posting.account &&
          each.amount === posting.amount,
      );

      if (heir !== -1) {
        unclaimed.splice(heir, 1);
        continue;
      }
    }

    throw new RuleBroken({
      rule: "Rule 3: a reconciled posting keeps its account and amount",
      detail: `${op} left posting ${id} ${JSON.stringify(posting)} as ${JSON.stringify(now.get(id) ?? "gone")}`,
    });
  }
};

const RULE_TARGETS = new Map([
  ["account", "SELECT id FROM accounts WHERE type IN ('asset', 'liability')"],
  ["category", "SELECT id FROM accounts WHERE type IN ('expense', 'income')"],
  ["category_group", "SELECT id FROM category_groups"],
  ["payee", "SELECT id FROM payees"],
]);

const ID_OPS = new Set(["is", "isNot", "oneOf", "notOneOf", "set"]);

const RuleItems = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      op: Schema.optionalKey(Schema.String),
      field: Schema.optionalKey(Schema.String),
      value: Schema.optionalKey(Schema.Json),
    }),
  ),
);

const decodeRuleItems = Schema.decodeUnknownSync(RuleItems);

type RuleItem = (typeof RuleItems.Type)[number];

const isList = Schema.is(Schema.Array(Schema.Json));

const danglingIn = (
  item: RuleItem,
  known: ReadonlyMap<string, ReadonlySet<string>>,
  schedules: ReadonlySet<string>,
) => {
  const { op = "", field = "", value } = item;
  const named = (isList(value) ? value : [value]).filter(Predicate.isString);
  const targets = ID_OPS.has(op) ? known.get(field) : undefined;
  const missing =
    targets === undefined ? [] : named.flatMap((id) => (targets.has(id) ? [] : [{ field, id }]));
  return op === "link-schedule" && !named.some((id) => schedules.has(id))
    ? [...missing, { field: "schedule", id: JSON.stringify(value) }]
    : missing;
};

export const referencesExist = (world: World) => {
  const dangling: object[] = [
    ...world.db.all("PRAGMA foreign_key_check"),
    ...world.db.all(
      `SELECT 'budget' AS row, category_id AS id FROM budgets
       WHERE category_id NOT IN (SELECT id FROM accounts WHERE type IN ('expense', 'income'))
       UNION ALL
       SELECT 'posting category', category_id FROM postings
       WHERE category_id IS NOT NULL
         AND category_id NOT IN
           (SELECT id FROM accounts WHERE type IN ('expense', 'income') AND system IS NULL)
       UNION ALL
       SELECT 'transaction schedule', schedule_id FROM transactions
       WHERE schedule_id IS NOT NULL AND schedule_id NOT IN (SELECT id FROM schedules)
       UNION ALL
       SELECT 'note', id FROM notes
       WHERE id NOT LIKE 'budget-%'
         AND id NOT IN (SELECT id FROM accounts UNION SELECT id FROM category_groups)`,
    ),
  ];
  const idsOf = (query: string) =>
    new Set(world.db.all<{ id: string }>(query).map((row) => row.id));
  const known = new Map([...RULE_TARGETS].map(([field, query]) => [field, idsOf(query)]));
  const schedules = idsOf("SELECT id FROM schedules");
  for (const rule of world.db.all<{ id: string; conditions: string; actions: string }>(
    "SELECT id, conditions, actions FROM rules",
  )) {
    for (const item of [...decodeRuleItems(rule.conditions), ...decodeRuleItems(rule.actions)]) {
      for (const missing of danglingIn(item, known, schedules)) {
        dangling.push({ rule: rule.id, ...missing });
      }
    }
  }

  if (dangling.length > 0) {
    throw new RuleBroken({
      rule: "Rule 4: everything points at something that exists",
      detail: show(dangling),
    });
  }
};

export const refusalChangedNothing = (before: Dump, after: Dump, op: string, why: string) => {
  const difference = dumpDifference(before, after);
  if (difference !== null) {
    throw new RuleBroken({
      rule: "Rule 5: a refused operation changes nothing",
      detail: `${op} was refused (${why}) and changed:\n${difference}`,
    });
  }
};

const undone = (dump: Dump): Dump =>
  Object.fromEntries(Object.entries(dump).filter(([table]) => !BEYOND_UNDO.includes(table)));

export const restored = (expected: Dump, actual: Dump, what: string) => {
  const difference = dumpDifference(undone(expected), undone(actual));
  if (difference !== null) {
    throw new RuleBroken({
      rule: "Rule 6: undo restores the database exactly, and redo reapplies it",
      detail: `${what}; expected - and found +:\n${difference}`,
    });
  }
};

const rowsIn = (dump: Dump, table: string) => dumpedRows(dump[table] ?? "[]");

const FILES_ROWS = new Set(["import_transactions", "sync_bank_accounts"]);

export const rowsFiledBy = ({ op }: Write, before: Dump, after: Dump) => {
  const known = new Set(rowsIn(before, "imported_rows").map((row) => row.id));
  return FILES_ROWS.has(op)
    ? rowsIn(after, "imported_rows").filter((row) => !known.has(row.id))
    : [];
};

export const withFiled = (dump: Dump, filed: ReturnType<typeof rowsFiledBy>): Dump => {
  const idsIn = (table: string) => new Set(rowsIn(dump, table).map((row) => row.id));
  const [transactions, accounts] = [idsIn("transactions"), idsIn("accounts")];
  const kept = filed.filter(
    (row) => transactions.has(row.transaction_id) && accounts.has(row.account_id),
  );
  return kept.length === 0
    ? dump
    : {
        ...dump,
        imported_rows: JSON.stringify(
          [...rowsIn(dump, "imported_rows"), ...kept].toSorted(
            (a, b) => Number(a.id) - Number(b.id),
          ),
        ),
      };
};

export interface Posting {
  readonly id: string;
  readonly transaction: string;
  readonly account: string;
  readonly amount: number;
  readonly cleared: number;
  readonly category: string | null;
  readonly type: string;
  readonly system: string | null;
  readonly onBudget: number;
}

export type Postings = readonly Posting[];

export const postingsOf = (world: World): Postings =>
  world.db.all<{ [K in keyof Posting]: Posting[K] }>(
    `SELECT p.id, p.transaction_id AS "transaction", p.account_id AS account, p.amount, p.cleared,
       p.category_id AS category, a.type, a.system, a.on_budget AS onBudget
     FROM postings p JOIN accounts a ON a.id = p.account_id ORDER BY p.sort_order`,
  );

export type RuleBodies = ReadonlyMap<string, string>;

export const ruleBodies = (world: World): RuleBodies =>
  new Map(
    world.db
      .all<{ id: string; stage: string; conditions: string; actions: string }>(
        "SELECT id, stage, conditions, actions FROM rules",
      )
      .map(({ id, ...rule }) => [id, JSON.stringify(rule)]),
  );

const RuleBody = Schema.fromJsonString(
  Schema.Struct({ stage: Schema.String, conditions: RuleItems, actions: RuleItems }),
);

const bodyOf = Schema.decodeUnknownSync(RuleBody);

const applySets = ({ op, input }: Write, rules: RuleBodies, field: string) =>
  op === "apply_rules" &&
  [...[...rules.values()].flatMap((body) => bodyOf(body).actions), ...(input.actions ?? [])].some(
    (action) => action.op === "set" && action.field === field,
  );

const nameCleared = ({ op, input }: Write, transaction: string, account: string) => {
  if (op === "import_transactions") {
    return input.account === account;
  }
  if (op === "update_transactions") {
    return (
      input.ids?.includes(transaction) === true &&
      input.account === account &&
      input.cleared !== undefined
    );
  }
  if (op !== "update_transaction" || input.id !== transaction) {
    return false;
  }
  return input.postings === undefined
    ? input.account === account && input.cleared !== undefined
    : input.postings.some((each) => each.account === account && each.cleared !== undefined);
};

export const clearedMarksStay = (
  before: Postings,
  after: Postings,
  rules: RuleBodies,
  write: Write,
) => {
  if (applySets(write, rules, "cleared")) {
    return;
  }
  const sides = (postings: Postings) =>
    Map.groupBy(postings, (posting) => `${posting.transaction} ${posting.account}`);
  const now = sides(after);
  for (const [side, postings] of sides(before)) {
    const later = now.get(side);
    const { transaction, account } = present(postings[0]);
    const aLineWentWithItsMark = later?.length !== postings.length;
    if (aLineWentWithItsMark || nameCleared(write, transaction, account)) {
      continue;
    }
    const marked = postings.filter((posting) => posting.cleared !== 0).length;
    const stillMarked = later.filter((posting) => posting.cleared !== 0).length;
    if (stillMarked < marked) {
      throw new RuleBroken({
        rule: "Rule 7: a cleared mark stays until a write names it",
        detail: `${write.op} ${write.said} took it off ${JSON.stringify(postings)}: ${JSON.stringify(later)}`,
      });
    }
  }
};

export const transferCategoriesStay = (
  before: Postings,
  after: Postings,
  rules: RuleBodies,
  write: Write,
) => {
  const { op, input, said } = write;
  if (op === "delete_category" || op === "delete_category_group") {
    return;
  }
  if (applySets(write, rules, "category")) {
    return;
  }
  const accountsOf = (postings: Postings, transaction: string) =>
    postings
      .filter((posting) => posting.transaction === transaction)
      .map((posting) => posting.account)
      .toSorted()
      .join(",");
  const crossesBudget = (postings: Postings, off: Posting) =>
    off.onBudget === 0 &&
    postings.some((each) => each.transaction === off.transaction && each.onBudget === 1);
  const fromBudgetSide = (transaction: string) =>
    before.some(
      (posting) =>
        posting.transaction === transaction &&
        posting.account === input.account &&
        posting.onBudget === 1,
    );

  const named = (transaction: string) =>
    (op === "update_transaction" &&
      input.id === transaction &&
      (input.postings !== undefined ||
        input.splits !== undefined ||
        (input.category !== undefined && fromBudgetSide(transaction)))) ||
    (op === "update_transactions" &&
      input.ids?.includes(transaction) === true &&
      input.category !== undefined &&
      fromBudgetSide(transaction));

  for (const posting of before) {
    if (posting.category === null || named(posting.transaction)) {
      continue;
    }
    const stillCrossesTheBudgetThatGivesTheCategoryMeaning = crossesBudget(before, posting);
    if (!stillCrossesTheBudgetThatGivesTheCategoryMeaning) {
      continue;
    }
    if (accountsOf(before, posting.transaction) !== accountsOf(after, posting.transaction)) {
      continue;
    }
    const later = after.filter(
      (each) => each.transaction === posting.transaction && each.account === posting.account,
    );
    if (!later.some((each) => each.category === posting.category)) {
      throw new RuleBroken({
        rule: "Rule 8: a transfer's category stays while the transfer does",
        detail: `${op} ${said} took ${posting.category} off ${posting.id}`,
      });
    }
  }
};

export const pickedCategoryStays = (
  world: World,
  { op, input, said }: Write,
  created: Transaction,
) => {
  const picked = input.category;
  if (op !== "create_transaction" || picked === undefined || input.splits !== undefined) {
    return;
  }
  const { postings } = created;
  if (input.transferAccount !== undefined) {
    const [own, other] = postings;
    const budgets = world.db.all(
      sql`SELECT DISTINCT on_budget FROM accounts
          WHERE id IN (${present(own).accountId}, ${present(other).accountId})`,
    );
    const nowhereToCarryACategory = budgets.length === 1;
    if (nowhereToCarryACategory) {
      return;
    }
  }
  const kept = postings.some(
    (posting) => posting.accountId === picked || posting.categoryId === picked,
  );
  if (!kept) {
    throw new RuleBroken({
      rule: "Rule 9: a category named in create_transaction stays",
      detail: `${said} became ${JSON.stringify(postings)}`,
    });
  }
};

const RULE_MAY_REFUSE = /A rule deleted the transaction/u;

export const noRuleRefuses = Effect.fnUntraced(function* noRuleRefuses(
  world: World,
  op: string,
  input: JsonRecord,
  why: string,
) {
  if (op !== "create_transaction" && op !== "import_transactions") {
    return;
  }
  if (RULE_MAY_REFUSE.test(why)) {
    return;
  }
  if (yield* world.succeedsWithoutRules(op, input)) {
    throw new RuleBroken({
      rule: "Rule 10: a rule never makes a new transaction fail",
      detail: `${op} ${JSON.stringify(input)} was refused (${why}), and passes with no rules`,
    });
  }
});

export type Rollover = ReadonlyMap<string, readonly { month: string; carryover: boolean }[]>;

export const rolloverAfter = (rollover: Rollover, { op, input }: Write): Rollover => {
  if (op !== "set_carryover") {
    return rollover;
  }
  const category = present(input.category);
  const said = { month: present(input.month), carryover: present(input.carryover) };
  return new Map(rollover).set(category, [...(rollover.get(category) ?? []), said]);
};

export const rolloverAsSaid = Effect.fnUntraced(function* rolloverAsSaid(
  world: World,
  rollover: Rollover,
) {
  if (rollover.size === 0) {
    return;
  }
  const { range } = yield* world.call("get_budget", { count: 1 });
  const months = new Set([
    ...[...rollover.values()].flatMap((said) => said.map((each) => each.month)),
    addMonths(range.end, 1),
    addMonths(range.end, 2),
  ]);

  for (const month of months) {
    const view = yield* world.call("get_budget", { month, count: 1 });
    for (const { id, carryover } of present(view.months[0]).categories) {
      const said = rollover.get(id) ?? [];
      const expected = said.findLast((each) => each.month <= month)?.carryover ?? false;
      if (carryover !== expected) {
        throw new RuleBroken({
          rule: "Rule 11: rollover stays as the latest set_carryover said",
          detail: `${id} in ${month} is ${carryover}; set_carryover said ${JSON.stringify(said)}`,
        });
      }
    }
  }
});

const isBalanceLine = (each: Posting) => each.type === "asset" || each.type === "liability";

const categoriesOf = (postings: Postings) => postings.flatMap((each) => each.category ?? []);

const without = (from: readonly string[], taken: readonly string[]) => {
  const rest = [...from];
  for (const one of taken) {
    const index = rest.indexOf(one);
    if (index !== -1) {
      rest.splice(index, 1);
    }
  }
  return rest;
};

const touchesBudget = (postings: Postings) =>
  postings.some((each) => isBalanceLine(each) && each.onBudget !== 0);

const alike = (postings: Postings, { account, amount }: Posting) =>
  postings.filter((each) => each.account === account && each.amount === amount);

const miscountedCategories = ({
  keep,
  drop,
  merged,
}: {
  readonly keep: Postings;
  readonly drop: Postings;
  readonly merged: Postings;
}) => {
  const counts = touchesBudget(keep) && touchesBudget(drop);
  for (const line of keep) {
    const group = alike(keep, line);
    const own = categoriesOf(group);
    const now = categoriesOf(alike(merged, line));
    const added = without(now, own);
    const spare = without(categoriesOf(alike(drop, line)), own);
    const open =
      counts && isBalanceLine(line) && line.onBudget === 0 ? group.length - own.length : 0;
    if (
      without(own, now).length > 0 ||
      without(added, spare).length > 0 ||
      added.length !== Math.min(open, spare.length)
    ) {
      return `${line.account} ${line.amount}: kept [${own.join(", ")}], could take [${spare.join(", ")}] on ${open} lines; found [${now.join(", ")}]`;
    }
  }
  return null;
};

export const mergeKeepsBothCopies = (before: Postings, after: Postings, { input }: Write) => {
  const broken = (detail: string) =>
    new RuleBroken({
      rule: "Rule 12: a merge keeps what both copies had",
      detail: `${input.keep}: ${detail}`,
    });
  const lines = (postings: Postings) =>
    postings.map((each) => `${each.account} ${each.amount} ${each.category}`).toSorted();
  const copy = (id: string) => before.filter((posting) => posting.transaction === id);
  const [keep, drop] = [copy(present(input.keep)), copy(present(input.drop))];
  const shared = keep.find(
    (posting) =>
      isBalanceLine(posting) &&
      drop.some((each) => each.account === posting.account && each.amount === posting.amount),
  );
  if (shared === undefined) {
    throw broken("the copies share no account and amount");
  }
  const twin = present(
    drop.find((each) => each.account === shared.account && each.amount === shared.amount),
  );
  const others = keep.filter((posting) => posting !== shared);
  const isUncategorized = others.every((posting) => posting.system === "uncategorized");
  const taken = isUncategorized ? drop.filter((each) => each !== twin) : others;
  const takesCategory =
    isUncategorized &&
    twin.category !== null &&
    shared.onBudget === 0 &&
    taken.some((each) => each.onBudget !== 0);
  const joined = takesCategory ? { ...shared, category: twin.category } : shared;
  const merged = after.filter((posting) => posting.transaction === input.keep);
  const compared = (postings: Postings) =>
    lines(isUncategorized ? postings : postings.map((each) => ({ ...each, category: null })));
  const [expected, found] = [compared([joined, ...taken]), compared(merged)];
  if (expected.join(",") !== found.join(",")) {
    throw broken(`expected ${expected.join(", ")}; found ${found.join(", ")}`);
  }
  if (!isUncategorized) {
    const miscounted = miscountedCategories({ keep, drop, merged });
    if (miscounted !== null) {
      throw broken(miscounted);
    }
  }
  if (
    (shared.cleared !== 0 || twin.cleared !== 0) &&
    !merged.some(
      (each) =>
        each.account === shared.account && each.amount === shared.amount && each.cleared !== 0,
    )
  ) {
    throw broken("the shared posting lost its cleared mark");
  }
};

const LEARNS = new Set(["create_transaction", "update_transaction", "update_transactions"]);

const learnable = (body: string) => {
  const { stage, conditions, actions } = bodyOf(body);
  const [condition] = conditions;
  const [action] = actions;
  return (
    stage === "default" &&
    conditions.length === 1 &&
    condition?.field === "payee" &&
    condition?.op === "is" &&
    actions.length === 1 &&
    action?.op === "set" &&
    action?.field === "category"
  );
};

export const onlyLearningRewritesRules = (before: RuleBodies, after: RuleBodies, op: string) => {
  if (!LEARNS.has(op) && op !== "categorize_transactions") {
    return;
  }
  const broken = (what: string) =>
    new RuleBroken({
      rule: "Rule 13: a write about a transaction leaves other rules alone",
      detail: `${op} ${what}`,
    });

  for (const [id, body] of before) {
    if (after.get(id) !== body && !(LEARNS.has(op) && learnable(body))) {
      throw broken(`changed rule ${id}: ${body} to ${after.get(id) ?? "nothing"}`);
    }
  }

  for (const [id, body] of after) {
    if (!before.has(id) && !(LEARNS.has(op) && learnable(body))) {
      throw broken(`made rule ${id}: ${body}`);
    }
  }
};

export const heldLines = (world: World): ReadonlySet<string> =>
  new Set(
    world.db
      .all<{ id: string }>("SELECT imported_id AS id FROM postings WHERE imported_id IS NOT NULL")
      .map(({ id }) => id),
  );

export const deletedLinesStayOut = (
  goneBeforeTheFetch: ReadonlySet<string>,
  held: ReadonlySet<string>,
) => {
  const back = [...goneBeforeTheFetch].filter((id) => held.has(id));
  if (back.length > 0) {
    throw new RuleBroken({
      rule: "Rule 14: a bank line taken once and deleted or undone stays out of later fetches",
      detail: `the fetch brought back ${back.join(", ")}`,
    });
  }
};

export const secondFetchChangedNothing = (
  before: Dump,
  after: Dump,
  { added, updated }: { readonly added: number; readonly updated: number },
) => {
  const difference = dumpDifference(undone(before), undone(after));
  if (difference !== null || added + updated > 0) {
    throw new RuleBroken({
      rule: "Rule 15: a second fetch finds nothing to do",
      detail: `it added ${added}, updated ${updated} and changed:\n${difference ?? "nothing"}`,
    });
  }
};
