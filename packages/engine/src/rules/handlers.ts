import { Schema } from "effect";
import type { rules } from "@reeve/contract/catalog";
import type { RuleAction, RuleCondition, RuleEntity } from "./types.ts";
import type { Transaction } from "@reeve/contract";
import { ruleCategory } from "@reeve/contract/rules";
import { eq } from "drizzle-orm";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { accountsInScope, hasScope } from "../ledger/account-scope.ts";
import * as t from "../db/schema.ts";
import type { DomainHandlers } from "../handler.ts";
import { listRegister } from "../ledger/register.ts";
import {
  deleteTransactions,
  draftFrom,
  entryPostings,
  getTransaction,
  heldAccounts,
  moneyLeftUndone,
  reconciledTransactions,
  updateTransaction,
} from "../ledger/transactions.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import { areScheduleConditionsEqual, extractScheduleConds } from "../schedules/status.ts";
import { Action } from "./action.ts";
import { ruleActivity } from "./activity.ts";
import { RuleError } from "./condition.ts";
import { stopLearning, updatePayeeRenameRule } from "./learn.ts";
import { transactionRules } from "./explain.ts";
import { joinOtherLeg } from "../imports/reconcile.ts";
import { keptCounterparty, matchingRows } from "./query.ts";
import type { RegisterMatch } from "./query.ts";
import type { Rule } from "./rule.ts";
import { iterateIds, rankRules } from "./rule.ts";
import { fillRuleCategories, pendingCategories } from "./pending.ts";
import { applyActions, runRules } from "./run.ts";
import {
  actionData,
  deleteRules,
  entityOf,
  getRuleRow,
  insertRule,
  loadRules,
  refuseMissingNames,
  updateRule,
  validRule,
} from "./store.ts";
import { defined } from "../defined.ts";

const listRules = (book: Book, payee: string | undefined) => {
  const loaded = loadRules(book.db);
  const entities = new Map(loaded.map(({ entity, rule }) => [rule, entity]));
  let ranked = rankRules(loaded.map(({ rule }) => rule));

  if (payee !== undefined) {
    const named = new Set<Rule>();
    iterateIds(ranked, "payee", (rule, id) => {
      if (id === payee) {
        named.add(rule);
      }
    });
    ranked = ranked.filter((rule) => named.has(rule));
  }

  return ranked.map((rule) => defined(entities.get(rule)));
};

const conditionsOf = (conditions: readonly RuleCondition[], conditionsOp: "and" | "or" = "and") =>
  validRule({ stage: "default", conditionsOp, conditions, actions: [] }).conditions;

const actionsOf = (actions: readonly RuleAction[]): Action[] => {
  try {
    return actions
      .map(actionData)
      .map((each) => new Action(each.op, each.field ?? null, each.value, each.options));
  } catch (error) {
    if (Schema.is(RuleError)(error)) {
      return invalid(error.message);
    }

    throw error;
  }
};

interface Selection {
  readonly ids?: readonly string[];
  readonly account?: string;
  readonly conditions?: readonly RuleCondition[];
  readonly conditionsOp?: "and" | "or";
}

const selectRows = (book: Book, selection: Selection): RegisterMatch[] => {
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
          (row.type === "asset" || row.type === "liability") &&
          (selection.account === undefined || row.accountId === selection.account),
      );
  }

  if (selection.conditions === undefined) {
    return invalid("Name the transactions: ids or conditions");
  }

  return matchingRows(
    book.db,
    conditionsOf(selection.conditions, selection.conditionsOp),
    selection.conditionsOp ?? "and",
    selection.account,
  );
};

const writeBack = (book: Book, id: string, before: EntryDraft, after: EntryDraft) => {
  const { db } = book;

  if (JSON.stringify(before) === JSON.stringify(after)) {
    return false;
  }

  const header: Partial<typeof t.transactions.$inferInsert> = {};

  if (after.scheduleId !== before.scheduleId) {
    header.scheduleId = after.scheduleId;
  }

  if (after.importedPayee !== before.importedPayee) {
    header.importedPayee = after.importedPayee;
  }

  if (Object.keys(header).length > 0) {
    db.update(t.transactions).set(header).where(eq(t.transactions.id, id)).run();
  }

  const lines =
    after.splits !== null && after.splits.length > 0
      ? { splits: after.splits }
      : { category: after.category, transferAccount: after.transferAccount };

  const registerChanged =
    after.amount !== before.amount ||
    after.category !== before.category ||
    after.transferAccount !== before.transferAccount ||
    JSON.stringify(after.splits) !== JSON.stringify(before.splits) ||
    after.cleared !== before.cleared;

  updateTransaction(
    book,
    {
      id,
      ...(after.date === before.date ? {} : { date: after.date }),
      ...(after.payee === before.payee ? {} : { payee: after.payee }),
      ...(after.notes === before.notes ? {} : { notes: after.notes }),
      ...(after.account === before.account
        ? registerChanged
          ? { account: before.account, amount: after.amount, cleared: after.cleared, ...lines }
          : {}
        : { postings: entryPostings(db, after, heldAccounts(db, id)) }),
    },
    { learn: false },
  );

  return true;
};

const applyRules = (
  book: Book,
  input: Selection & { readonly rule?: string; readonly actions?: readonly RuleAction[] },
) => {
  const { db } = book;
  let actions: Action[] | undefined;
  let selection: Selection = input;

  if (input.rule !== undefined) {
    const entity = entityOf(getRuleRow(db, input.rule));
    actions = actionsOf(entity.actions);

    if (input.ids === undefined && input.conditions === undefined) {
      selection = { ...input, conditions: entity.conditions, conditionsOp: entity.conditionsOp };
    }
  } else if (input.actions !== undefined) {
    actions = actionsOf(input.actions);
  }

  const rows = selectRows(book, selection);

  const was = new Map(
    rows.map((row) => [row.transactionId, JSON.stringify(getTransaction(db, row.transactionId))]),
  );

  const deleted = new Set<string>();

  for (const row of rows) {
    if (deleted.has(row.transactionId)) {
      continue;
    }

    const sides = getTransaction(db, row.transactionId).postings;

    if (!sides.some((posting) => posting.accountId === row.accountId)) {
      continue;
    }

    const before = draftFrom(db, row.transactionId, row.accountId);

    const reconciled =
      db
        .select({ reconciled: t.postings.reconciled })
        .from(t.postings)
        .where(eq(t.postings.id, row.postingId))
        .get()?.reconciled ?? false;

    const context = {
      id: row.transactionId,
      reconciled,
      counterpartyAccount: keptCounterparty(db, row.accountId, before.importedId),
    };

    const after =
      actions === undefined
        ? runRules(db, before, context)
        : applyActions(db, before, actions, context);

    if (after === null) {
      if (reconciledTransactions(db, [row.transactionId]).size > 0) {
        continue;
      }

      deleteTransactions(book, [row.transactionId]);
      deleted.add(row.transactionId);
    } else {
      const written = moneyLeftUndone(db, before, after, row.transactionId);
      writeBack(book, row.transactionId, before, written);

      const joined =
        before.transferAccount === null ? joinOtherLeg(book, row.transactionId, written) : null;

      if (joined !== null) {
        deleted.add(joined);
      }
    }
  }

  if (actions !== undefined) {
    fillRuleCategories(book, { ids: [...was.keys()].filter((id) => !deleted.has(id)) });
  }

  return {
    updated: [...was.keys()]
      .filter((id) => !deleted.has(id))
      .map((id): Transaction => getTransaction(db, id))
      .filter((transaction) => JSON.stringify(transaction) !== was.get(transaction.id)),
    deleted: [...deleted],
  };
};

export type HeldTransactions = (book: Book, ids: readonly string[]) => ReadonlySet<string>;

const noneHeld: HeldTransactions = () => new Set();

interface Recategorization {
  readonly id: string;
  readonly before: EntryDraft;
  readonly after: EntryDraft;
}

const recategorizations = (
  book: Book,
  rows: readonly RegisterMatch[],
  category: string,
  held: HeldTransactions,
): Recategorization[] => {
  const { db } = book;
  const first = new Map<string, RegisterMatch>();

  for (const row of rows) {
    if (!first.has(row.transactionId)) {
      first.set(row.transactionId, row);
    }
  }

  const skip = held(book, [...first.keys()]);
  const actions = actionsOf([{ op: "set", field: "category", value: category }]);

  return [...first].flatMap(([id, row]) => {
    if (skip.has(id)) {
      return [];
    }

    const before = draftFrom(db, id, row.accountId);

    if (before.splits !== null || before.transferAccount !== null) {
      return [];
    }

    const after = applyActions(db, before, actions, { id });

    return after === null || after.category === before.category ? [] : [{ id, before, after }];
  });
};

const ruleRows = (book: Book, rule: RuleEntity) =>
  matchingRows(book.db, conditionsOf(rule.conditions, rule.conditionsOp), rule.conditionsOp);

const recategorize = (book: Book, rule: RuleEntity, category: string, held: HeldTransactions) =>
  recategorizations(book, ruleRows(book, rule), category, held)
    .filter(({ id, before, after }) => writeBack(book, id, before, after))
    .map(({ id }) => id);

const setsPayee = (rule: RuleEntity) =>
  rule.actions.some((action) => action.op === "set" && action.field === "payee");

const categorizeRenamed = (book: Book, rule: RuleEntity) =>
  setsPayee(rule)
    ? fillRuleCategories(book, {
        ids: [...new Set(ruleRows(book, rule).map((row) => row.transactionId))],
      })
    : [];

const SCHEDULE_FIELDS = ["payee", "account", "amount", "date"] as const;

const refuseScheduleChange = (book: Book, before: RuleEntity, after: Partial<RuleEntity>) => {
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

  const changed = SCHEDULE_FIELDS.filter(
    (field) => !areScheduleConditionsEqual(was[field], now[field]),
  );

  if (changed.length > 0) {
    invalid(`This rule belongs to ${named}: change its ${changed.join(", ")} with update_schedule`);
  }

  if ((after.conditionsOp ?? before.conditionsOp) !== before.conditionsOp) {
    invalid(`This rule belongs to ${named}: all of its conditions have to match`);
  }

  const linked = (actions: readonly RuleAction[]) =>
    actions.some((action) => action.op === "link-schedule" && action.value === schedule.id);

  if (linked(before.actions) && !linked(after.actions ?? before.actions)) {
    invalid(`This rule belongs to ${named}: it has to keep its link-schedule action`);
  }
};

export const ruleHandlers = {
  list_rules: (book, input) => listRules(book, input.payee),
  rule_activity: (book, input) => ruleActivity(book, input),
  get_rule: (book, input) => entityOf(getRuleRow(book.db, input.id)),
  create_rule: (book, input, held: HeldTransactions = noneHeld) => {
    const { recategorize: wanted = true, ...shape } = input;
    refuseMissingNames(book.db, shape);

    const rule = insertRule(book.db, {
      ...shape,
      stage: shape.stage ?? "default",
      conditionsOp: shape.conditionsOp ?? "and",
    });

    stopLearning(book.db, rule);
    const category = ruleCategory(rule.actions);

    const recategorized =
      wanted && category !== null ? recategorize(book, rule, category, held) : [];

    return { ...rule, recategorized, categorized: categorizeRenamed(book, rule) };
  },
  update_rule: (book, input, held: HeldTransactions = noneHeld) => {
    const { id, recategorize: wanted = true, ...change } = input;
    const before = entityOf(getRuleRow(book.db, id));
    refuseScheduleChange(book, before, change);
    refuseMissingNames(book.db, { ...before, ...change }, before);
    const was = ruleCategory(before.actions);
    const rule = updateRule(book.db, id, change);
    stopLearning(book.db, rule);
    const category = ruleCategory(rule.actions);

    const recategorized =
      wanted && category !== null && category !== was
        ? recategorize(book, rule, category, held)
        : [];

    return { ...rule, recategorized, categorized: categorizeRenamed(book, rule) };
  },
  delete_rules: (book, input) => deleteRules(book.db, input.ids),
  apply_rules: (book, input) => applyRules(book, input),
  preview_rule: (book, input, held: HeldTransactions = noneHeld) => {
    let { conditions } = input;
    let { conditionsOp } = input;

    if (input.rule !== undefined) {
      const entity = entityOf(getRuleRow(book.db, input.rule));
      conditions ??= entity.conditions;
      conditionsOp ??= entity.conditionsOp;
    }

    if (conditions === undefined) {
      return invalid("Give a rule or conditions");
    }

    const everyMatch = matchingRows(
      book.db,
      conditionsOf(conditions, conditionsOp),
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
      ? matchingRows(book.db, conditionsOf(conditions, conditionsOp), conditionsOp ?? "and")
      : matches;

    return {
      rows,
      total: matches.length,
      transactions,
      recategorizes: recategorizations(book, everywhere, input.category, held).length,
    };
  },
  transaction_rules: (book, input) => transactionRules(book, input),
  run_rules: (book, input) => {
    const ruled = runRules(
      book.db,
      {
        date: input.date,
        account: input.account,
        amount: input.amount,
        payee: input.payee ?? null,
        category: input.category ?? null,
        transferAccount: input.transferAccount ?? null,
        splits: input.splits ?? null,
        notes: input.notes ?? null,
        cleared: input.cleared ?? false,
        importedPayee: input.importedPayee ?? null,
        importedId: null,
        scheduleId: input.scheduleId ?? null,
      },
      { counterpartyAccount: input.counterpartyAccount ?? null },
    );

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

    return { ...rule, categorized: categorizeRenamed(book, rule) };
  },
  pending_rule_categories: (book, input) => ({ transactions: pendingCategories(book, input) }),
  apply_rule_categories: (book, input) => ({ categorized: fillRuleCategories(book, input) }),
} satisfies DomainHandlers<typeof rules>;
