import type { rules } from "@reeve/contract/catalog";
import type { RuleEntity, StoredAction, StoredRule } from "./types.ts";
import type { Transaction } from "@reeve/contract";
import { eq } from "drizzle-orm";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { accountsInScope, hasScope } from "../ledger/account-scope.ts";
import * as t from "../db/schema.ts";
import type { Db } from "../db/open.ts";
import type { BookInput, DomainHandlers, OperationSuccess } from "../handler.ts";
import { atOnce } from "../slices.ts";
import type { Slices } from "../slices.ts";
import { listRegister } from "../ledger/register.ts";
import {
  deleteTransactions,
  draftFrom,
  entryOf,
  entryPostings,
  getTransaction,
  heldAccounts,
  moneyLeftUndone,
  reconciledTransactions,
  updateTransaction,
} from "../ledger/transactions.ts";
import type { EntryDraft, TransactionChange } from "../ledger/transactions.ts";
import {
  areScheduleConditionsEqual,
  extractScheduleConds,
  SCHEDULE_PARTS,
} from "../schedules/status.ts";
import type { Action } from "./action.ts";
import { ruleActivity } from "./activity.ts";
import { stopLearning, updatePayeeRenameRule } from "./learn.ts";
import { transactionRules } from "./explain.ts";
import { joinOtherLeg } from "../imports/reconcile.ts";
import { matchingInSlices, matchingRows } from "./query.ts";
import type { RegisterMatch } from "./query.ts";
import { namesId, setsOnEntry } from "./rule.ts";
import { fillInSlices, fillRuleCategories, pendingCategories } from "./pending.ts";
import { namedInRule } from "../ledger/rule-references.ts";
import { receiptAppliedTransactions, settle } from "../receipts/compatibility.ts";
import { applyActions, contextOf, rulesToRun, runRules } from "./run.ts";
import type { EntryContext, RulesToRun } from "./run.ts";
import {
  deleteRules,
  categorySetBy,
  getRuleRow,
  insertRule,
  rankedRules,
  refuseMissingNames,
  ruleProblem,
  ruleRows as storedRules,
  shownRule,
  storedRule,
  updateRule,
  validRule,
} from "./store.ts";
import type { RuleColumns } from "./store.ts";
import { changeRow } from "../db/change.ts";
import { isBalance } from "../ledger/account-row.ts";
import { defined } from "../defined.ts";

const listRules = (book: Book, payee: string | undefined) => {
  const read = rankedRules(book.db).flatMap(({ rule, entity }) =>
    payee === undefined || namesId(rule, "payee", payee) ? [shownRule(entity)] : [],
  );
  const skipped = storedRules(book.db).flatMap((row) =>
    ruleProblem(row) !== null && (payee === undefined || namedInRule(row, "payee").has(payee))
      ? [shownRule(row)]
      : [],
  );
  return [
    ...read.filter((rule) => rule.unreadable === undefined),
    ...read.filter((rule) => rule.unreadable !== undefined),
    ...skipped,
  ];
};

const compiled = (rule: Partial<RuleColumns>) =>
  validRule({ stage: "default", conditionsOp: "and", conditions: [], actions: [], ...rule });

const conditionsOf = ({ conditions }: Pick<RuleColumns, "conditions">) =>
  compiled({ conditions }).conditions;

const actionsOf = ({ actions }: Pick<RuleColumns, "actions">) => compiled({ actions }).actions;

interface Selection {
  readonly ids?: readonly string[];
  readonly account?: string;
  readonly conditions?: unknown;
  readonly conditionsOp?: "and" | "or";
}

const selectRows = function* selectRows(book: Book, selection: Selection): Slices<RegisterMatch[]> {
  if (selection.ids !== undefined) {
    const ids = new Set(selection.ids);
    for (const id of ids) {
      getTransaction(book.db, id);
    }
    return book.db
      .select({
        transactionId: t.postings.transactionId,
        postingId: t.postings.id,
        accountId: t.postings.accountId,
        type: t.accounts.type,
      })
      .from(t.postings)
      .innerJoin(t.accounts, eq(t.accounts.id, t.postings.accountId))
      .all()
      .filter(
        (row) =>
          ids.has(row.transactionId) &&
          isBalance(row) &&
          (selection.account === undefined || row.accountId === selection.account),
      );
  }
  if (selection.conditions === undefined) {
    return invalid("Name the transactions: ids or conditions");
  }
  return yield* matchingInSlices(
    book.db,
    conditionsOf({ conditions: selection.conditions }),
    selection.conditionsOp ?? "and",
    selection.account,
  );
};

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const movedPostings = (
  { db }: Book,
  id: string,
  before: EntryDraft,
  after: EntryDraft,
  setsCleared: boolean,
): NonNullable<TransactionChange["postings"]> => {
  const [own, ...lines] = entryPostings(db, after, heldAccounts(db, id));
  const { cleared: _cleared, ...unsaid } = defined(own);
  const saysCleared = setsCleared || after.cleared || before.cleared;
  return [saysCleared ? { ...unsaid, cleared: after.cleared } : unsaid, ...lines];
};

const lineChange = (
  book: Book,
  id: string,
  before: EntryDraft,
  after: EntryDraft,
  setsCleared: boolean,
) => {
  if (after.account !== before.account) {
    return { postings: movedPostings(book, id, before, after, setsCleared) };
  }
  const isSame =
    after.amount === before.amount &&
    after.category === before.category &&
    after.transferAccount === before.transferAccount &&
    JSON.stringify(after.splits) === JSON.stringify(before.splits) &&
    after.cleared === before.cleared;
  if (isSame) {
    return {};
  }
  const { account } = before;
  const { amount, cleared, splits, category, transferAccount } = after;
  return splits !== null && splits.length > 0
    ? { account, amount, cleared, splits }
    : { account, amount, cleared, category, transferAccount };
};

const transactionChange = (
  book: Book,
  id: string,
  before: EntryDraft,
  after: EntryDraft,
  setsCleared: boolean,
): TransactionChange => {
  const change: Mutable<TransactionChange> = {
    id,
    ...lineChange(book, id, before, after, setsCleared),
  };
  if (after.date !== before.date) {
    change.date = after.date;
  }
  if (after.payee !== before.payee) {
    change.payee = after.payee;
  }
  if (after.notes !== before.notes) {
    change.notes = after.notes;
  }
  return change;
};

const writeBack = (
  book: Book,
  id: string,
  before: EntryDraft,
  after: EntryDraft,
  setsCleared = false,
) => {
  const { db } = book;
  if (JSON.stringify(before) === JSON.stringify(after)) {
    return false;
  }
  changeRow(db, t.transactions, id, {
    scheduleId: after.scheduleId === before.scheduleId ? undefined : after.scheduleId,
    importedPayee: after.importedPayee === before.importedPayee ? undefined : after.importedPayee,
  });
  updateTransaction(book, transactionChange(book, id, before, after, setsCleared), {
    learn: false,
  });
  return true;
};

const ruledBy = (
  db: Db,
  before: EntryDraft,
  context: EntryContext,
  rules: RulesToRun,
  actions: readonly Action[] | undefined,
) => {
  if (actions !== undefined) {
    return {
      after: applyActions(db, before, actions, context, rules.preferences),
      setsCleared: setsOnEntry(actions, "cleared"),
    };
  }
  const ran: Action[] = [];
  const after = runRules(db, before, context, {
    rules,
    onRan: (rule) => {
      ran.push(...rule.actions);
    },
  });
  return { after, setsCleared: setsOnEntry(ran, "cleared") };
};

const keepingCategories = (before: EntryDraft, after: EntryDraft | null): EntryDraft | null =>
  after === null
    ? null
    : {
        ...after,
        category: before.category,
        splits: before.splits,
        transferAccount: before.transferAccount,
      };

const settledChanges = function* settledChanges(
  book: Book,
  was: ReadonlyMap<string, string>,
): Slices<Transaction[]> {
  const changed: string[] = [];
  for (const [id, json] of was) {
    yield;
    if (JSON.stringify(getTransaction(book.db, id)) !== json) {
      changed.push(id);
    }
  }
  settle(book, { transactions: changed });
  const updated: Transaction[] = [];
  for (const id of changed) {
    yield;
    updated.push(getTransaction(book.db, id));
  }
  return updated;
};

export const applyRules = function* applyRules(
  book: Book,
  input: BookInput<"apply_rules">,
): Slices<OperationSuccess<"apply_rules">> {
  const { db } = book;
  let actions: Action[] | undefined;
  let selection: Selection = input;
  if (input.rule !== undefined) {
    const stored = getRuleRow(db, input.rule);
    actions = actionsOf(stored);
    if (input.ids === undefined && input.conditions === undefined) {
      selection = {
        ...input,
        conditions: stored.conditions,
        conditionsOp: stored.conditionsOp,
      };
    }
  } else if (input.actions !== undefined) {
    actions = actionsOf({ actions: input.actions });
  }
  const rows = yield* selectRows(book, selection);
  const rules = rulesToRun(db);
  const was = new Map<string, string>();
  for (const { transactionId } of rows) {
    was.set(transactionId, JSON.stringify(getTransaction(db, transactionId)));
    yield;
  }
  const applied = receiptAppliedTransactions(book, [...was.keys()]);
  const deleted = new Set<string>();
  for (const row of rows) {
    yield;
    if (deleted.has(row.transactionId)) {
      continue;
    }
    const { postings } = getTransaction(db, row.transactionId);
    if (!postings.some((posting) => posting.accountId === row.accountId)) {
      continue;
    }
    const before = draftFrom(db, row.transactionId, row.accountId);
    const reconciled = postings.find(({ id }) => id === row.postingId)?.reconciled ?? false;
    const context = contextOf(db, row.transactionId, before, reconciled);
    const { after: ruled, setsCleared } = ruledBy(db, before, context, rules, actions);
    const after = applied.has(row.transactionId) ? keepingCategories(before, ruled) : ruled;
    if (after === null) {
      if (reconciledTransactions(db, [row.transactionId]).size > 0) {
        continue;
      }
      deleteTransactions(book, [row.transactionId]);
      deleted.add(row.transactionId);
    } else {
      const written = moneyLeftUndone(db, before, after, row.transactionId);
      writeBack(book, row.transactionId, before, written, setsCleared);
      const joined =
        before.transferAccount === null ? joinOtherLeg(book, row.transactionId, written) : null;
      if (joined !== null) {
        deleted.add(joined);
      }
    }
  }
  if (actions !== undefined) {
    yield* fillInSlices(book, { ids: [...was.keys()].filter((id) => !deleted.has(id)) });
  }
  for (const id of deleted) {
    was.delete(id);
  }
  return { updated: yield* settledChanges(book, was), deleted: [...deleted] };
};

interface Recategorization {
  readonly id: string;
  readonly before: EntryDraft;
  readonly after: EntryDraft;
}

const recategorizations = function* recategorizations(
  book: Book,
  rows: readonly RegisterMatch[],
  category: string,
): Slices<Recategorization[]> {
  const { db } = book;
  const first = new Map<string, RegisterMatch>();
  for (const row of rows) {
    if (!first.has(row.transactionId)) {
      first.set(row.transactionId, row);
    }
  }
  const skip = receiptAppliedTransactions(book, [...first.keys()]);
  const actions = actionsOf({ actions: [{ op: "set", field: "category", value: category }] });
  const found: Recategorization[] = [];
  for (const [id, row] of first) {
    yield;
    if (skip.has(id)) {
      continue;
    }
    const before = draftFrom(db, id, row.accountId);
    if (before.splits !== null || before.transferAccount !== null) {
      continue;
    }
    const after = applyActions(db, before, actions, { id });
    if (after !== null && after.category !== before.category) {
      found.push({ id, before, after });
    }
  }
  return found;
};

const ruleRows = (book: Book, rule: StoredRule) =>
  matchingInSlices(book.db, conditionsOf(rule), rule.conditionsOp);

const recategorize = function* recategorize(
  book: Book,
  rule: StoredRule,
  category: string,
): Slices<string[]> {
  const planned = yield* recategorizations(book, yield* ruleRows(book, rule), category);
  const written: string[] = [];
  for (const { id, before, after } of planned) {
    yield;
    if (writeBack(book, id, before, after)) {
      written.push(id);
    }
  }
  return written;
};

const setsPayee = (rule: StoredRule) =>
  rule.actions.some((action) => action.op === "set" && action.field === "payee");

const categorizeRenamed = function* categorizeRenamed(
  book: Book,
  rule: StoredRule,
): Slices<string[]> {
  if (!setsPayee(rule)) {
    return [];
  }
  const rows = yield* ruleRows(book, rule);
  return yield* fillInSlices(book, { ids: [...new Set(rows.map((row) => row.transactionId))] });
};

const carryOut = function* carryOut(
  book: Book,
  saved: RuleEntity,
  recategorizes: boolean,
  was: string | null = null,
) {
  const rule = storedRule(book.db, saved.id);
  stopLearning(book.db, rule);
  const category = categorySetBy(rule.actions);
  const recategorized =
    recategorizes && category !== null && category !== was
      ? yield* recategorize(book, rule, category)
      : [];
  return { ...saved, recategorized, categorized: yield* categorizeRenamed(book, rule) };
};

const refuseScheduleChange = (book: Book, before: StoredRule, after: Partial<StoredRule>) => {
  const schedule = book.db
    .select({ id: t.schedules.id, name: t.schedules.name })
    .from(t.schedules)
    .where(eq(t.schedules.ruleId, before.id))
    .get();
  if (schedule === undefined) {
    return;
  }
  const was = extractScheduleConds(before.conditions);
  const now = extractScheduleConds(after.conditions ?? before.conditions);
  const named = schedule.name === null ? "a schedule" : `schedule "${schedule.name}"`;
  const changed = SCHEDULE_PARTS.filter(
    (field) => !areScheduleConditionsEqual(was[field], now[field]),
  );
  if (changed.length > 0) {
    invalid(`This rule belongs to ${named}: change its ${changed.join(", ")} with update_schedule`);
  }
  if ((after.conditionsOp ?? before.conditionsOp) !== before.conditionsOp) {
    invalid(`This rule belongs to ${named}: all of its conditions have to match`);
  }
  const linked = (actions: readonly StoredAction[]) =>
    actions.some((action) => action.op === "link-schedule" && action.value === schedule.id);
  if (linked(before.actions) && !linked(after.actions ?? before.actions)) {
    invalid(`This rule belongs to ${named}: it has to keep its link-schedule action`);
  }
};

export const createRule = function* createRule(
  book: Book,
  input: BookInput<"create_rule">,
): Slices<OperationSuccess<"create_rule">> {
  const { recategorize: wanted = true, ...definition } = input;
  refuseMissingNames(book.db, definition);
  const rule = insertRule(book.db, {
    ...definition,
    stage: definition.stage ?? "default",
    conditionsOp: definition.conditionsOp ?? "and",
  });
  return yield* carryOut(book, rule, wanted);
};

export const changeRule = function* changeRule(
  book: Book,
  input: BookInput<"update_rule">,
): Slices<OperationSuccess<"update_rule">> {
  const { id, recategorize: wanted = true, ...change } = input;
  const before = storedRule(book.db, id);
  refuseScheduleChange(book, before, change);
  refuseMissingNames(book.db, { ...before, ...change }, before);
  const saved = updateRule(book.db, id, change);
  return yield* carryOut(book, saved, wanted, categorySetBy(before.actions));
};

export const ruleHandlers = {
  list_rules: (book, input) => listRules(book, input.payee),
  rule_activity: ruleActivity,
  get_rule: (book, input) => shownRule(getRuleRow(book.db, input.id)),
  create_rule: (book, input) => atOnce(createRule(book, input)),
  update_rule: (book, input) => atOnce(changeRule(book, input)),
  delete_rules: (book, input) => deleteRules(book.db, input.ids),
  apply_rules: (book, input) => atOnce(applyRules(book, input)),
  preview_rule: (book, input) => {
    const stored = input.rule === undefined ? undefined : getRuleRow(book.db, input.rule);
    const conditions = input.conditions ?? stored?.conditions;
    const conditionsOp = input.conditionsOp ?? stored?.conditionsOp;
    if (conditions === undefined) {
      return invalid("Give a rule or conditions");
    }
    const everyMatch = matchingRows(
      book.db,
      conditionsOf({ conditions }),
      conditionsOp ?? "and",
      input.account,
    );
    const inScope = new Set(accountsInScope(book, input));
    const matches = everyMatch.filter((match) => inScope.has(match.accountId));
    const limited = matches.slice(0, input.limit ?? 200);
    const postings = new Set(limited.map((match) => match.postingId));
    const page = listRegister(book, {
      ids: [...new Set(limited.map((match) => match.transactionId))],
      limit: Number.MAX_SAFE_INTEGER,
    });
    const rows = page.rows.filter((row) => postings.has(row.postingId));
    const transactions = new Set(matches.map((match) => match.transactionId)).size;
    if (input.category === undefined) {
      return { rows, total: matches.length, transactions };
    }
    const everywhere = hasScope(input)
      ? matchingRows(book.db, conditionsOf({ conditions }), conditionsOp ?? "and")
      : matches;
    return {
      rows,
      total: matches.length,
      transactions,
      recategorizes: atOnce(recategorizations(book, everywhere, input.category)).length,
    };
  },
  transaction_rules: transactionRules,
  run_rules: (book, input) => {
    const ruled = runRules(book.db, entryOf(input), {
      counterpartyAccount: input.counterpartyAccount ?? null,
    });
    if (ruled === null) {
      return null;
    }
    const { importedId: _importedId, ...entry } = ruled;
    return entry;
  },
  create_payee_rename_rule: (book, input) => {
    refuseMissingNames(book.db, {
      conditions: [],
      actions: [{ op: "set", field: "payee", value: input.to }],
    });
    const rule = updatePayeeRenameRule(book.db, input.fromNames, input.to);
    const categorized = atOnce(categorizeRenamed(book, storedRule(book.db, rule.id)));
    return { ...rule, categorized };
  },
  pending_rule_categories: (book, input) => ({ transactions: pendingCategories(book, input) }),
  apply_rule_categories: (book, input) => ({ categorized: fillRuleCategories(book, input) }),
} satisfies DomainHandlers<typeof rules>;
