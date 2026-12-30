import { Predicate } from "effect";
import type {
  Recurrence,
  RuleCondition,
  Schedule,
  ScheduleAmount,
  ScheduledTransaction,
  ScheduleStatus,
} from "./types.ts";
import type { Transaction } from "@reeve/contract";
import { dayToInt, intToDay, today as currentDay } from "@reeve/contract/rules";
import { and, asc, eq, gte } from "drizzle-orm";
import { invalid, newId, notFound, readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { addEntry, getTransaction } from "../ledger/transactions.ts";
import { payeeIdFor } from "../ledger/payees.ts";
import { readableItems, readRule } from "../rules/store.ts";
import type { StoredAction, StoredCondition, StoredRule } from "../rules/types.ts";
import { ruleValueOf } from "../rules/value.ts";
import {
  getNextDateAfter,
  getNextDateFrom,
  getRecurringDescription,
  isDateValue,
  isRecurrence,
} from "./recurrence.ts";
import type { DateCondition, DateValue, RecurConfig } from "./recurrence.ts";
import {
  areConditionValuesEqual,
  areScheduleConditionsEqual,
  computeSchedulePreviewTransactions,
  DEFAULT_UPCOMING_SCHEDULE_DAYS,
  extractScheduleConds,
  getScheduledAmount,
  getScheduleOccurrenceMatchStartDate,
  getStatus,
  storedAmountOf,
  isUpcomingLength,
  updateActions,
  updateConditions,
} from "./status.ts";
import type { StoredAmount, TypedCondition } from "./status.ts";
import { defined } from "../defined.ts";
import { nowMillis } from "../clock.ts";

type ScheduleRow = typeof t.schedules.$inferSelect;

export interface LoadedSchedule {
  readonly row: ScheduleRow;
  readonly nextDate: string | null;
  readonly conditions: readonly StoredCondition[];
  readonly actions: readonly StoredAction[];
  readonly payeeId: string | null;
  readonly accountId: string | null;
  readonly amount: StoredAmount | null;
  readonly date: DateValue | null;
  readonly dateOp: "is" | "isapprox";
  readonly entryKnown: boolean;
}

const ruleRow = (db: Db, id: string) => db.select().from(t.rules).where(eq(t.rules.id, id)).get();

type RuleRow = NonNullable<ReturnType<typeof ruleRow>>;

const titleOf = (row: ScheduleRow) => (row.name === null ? row.id : `"${row.name}"`);

const editableRule = (schedule: ScheduleRow, rule: RuleRow): StoredRule =>
  readRule(rule) ??
  invalid(
    `The schedule ${titleOf(schedule)} is stored in a form reeve cannot read, so it cannot be changed: delete it and create it again`,
  );

const idIn = (cond: StoredCondition | null) =>
  Predicate.isString(cond?.value) ? cond.value : null;

const isPlainSet = (action: StoredAction, field: string) =>
  action.op === "set" &&
  action.field === field &&
  action.splitIndex === undefined &&
  action.template === undefined &&
  action.formula === undefined;

export const setAction = (actions: readonly StoredAction[], field: string) =>
  actions.find((action) => isPlainSet(action, field));

const NO_RULE = { conditions: [], actions: [] };

const entryIsKnown = (
  rule: RuleRow,
  cond: StoredCondition | null,
  actions: readonly StoredAction[],
) => {
  if (!Array.isArray(rule.actions)) {
    return false;
  }

  if (Predicate.isNumber(setAction(actions, "amount")?.value)) {
    return true;
  }

  return Predicate.isNotNullish(cond?.value)
    ? storedAmountOf(cond) !== null
    : readRule(rule) !== null;
};

export const loadSchedule = (db: Db, row: ScheduleRow): LoadedSchedule => {
  const rule = ruleRow(db, row.ruleId);
  const { conditions, actions } = rule === undefined ? NO_RULE : readableItems(rule);
  const conds = extractScheduleConds(conditions);

  return {
    row,
    nextDate: row.nextDate === null ? null : intToDay(row.nextDate),
    conditions,
    actions,
    payeeId: idIn(conds.payee),
    accountId: idIn(conds.account),
    amount: conds.amount === null ? null : storedAmountOf(conds.amount),
    date: isDateValue(conds.date?.value) ? conds.date.value : null,
    dateOp: conds.date?.op === "is" ? "is" : "isapprox",
    entryKnown: rule !== undefined && entryIsKnown(rule, conds.amount, actions),
  };
};

const scheduleRow = (db: Db, id: string): ScheduleRow =>
  db.select().from(t.schedules).where(eq(t.schedules.id, id)).get() ?? notFound("schedule", id);

export const loadById = (db: Db, id: string): LoadedSchedule =>
  loadSchedule(db, scheduleRow(db, id));

const loadAll = (db: Db): LoadedSchedule[] =>
  db
    .select()
    .from(t.schedules)
    .orderBy(asc(t.schedules.createdAt))
    .all()
    .map((row) => loadSchedule(db, row));

const withDefaults = (config: RecurConfig) => {
  const skipWeekend = config.skipWeekend === true;
  const endMode = config.endMode ?? "never";

  return {
    start: config.start,
    frequency: config.frequency,
    interval: config.interval ?? 1,
    patterns: config.frequency === "monthly" ? (config.patterns ?? []) : [],
    skipWeekend,
    weekendSolveMode: skipWeekend ? (config.weekendSolveMode ?? "after") : null,
    endMode,
    endOccurrences: endMode === "after_n_occurrences" ? config.endOccurrences : null,
    endDate: endMode === "on_date" ? config.endDate : null,
  };
};

export const hasTransaction = (db: Db, schedule: LoadedSchedule): boolean => {
  if (schedule.nextDate === null) {
    return false;
  }

  const start = getScheduleOccurrenceMatchStartDate(
    { postsTransaction: schedule.row.postsTransaction, conditions: schedule.conditions },
    schedule.nextDate,
  );

  return (
    db
      .select({ id: t.transactions.id })
      .from(t.transactions)
      .where(
        and(
          eq(t.transactions.scheduleId, schedule.row.id),
          gte(t.transactions.date, dayToInt(start)),
        ),
      )
      .get() !== undefined
  );
};

const upcomingOf = (upcomingLength: string | undefined): string => {
  const value = upcomingLength ?? DEFAULT_UPCOMING_SCHEDULE_DAYS;

  return isUpcomingLength(value) ? value : invalid(`${value} is not an upcoming length`);
};

const statusOf = (db: Db, schedule: LoadedSchedule, upcomingLength: string, today: string) =>
  getStatus(
    schedule.nextDate,
    schedule.row.completed,
    hasTransaction(db, schedule),
    upcomingLength,
    today,
  );

const normalized = (date: DateValue): string | Recurrence =>
  isRecurrence(date) ? { ...date, interval: date.interval ?? 1 } : date;

const nameOf = (db: Db, table: typeof t.payees | typeof t.accounts, id: string | null) =>
  id === null
    ? null
    : (db.select({ name: table.name }).from(table).where(eq(table.id, id)).get()?.name ?? null);

const answeredAmount = (amount: StoredAmount): ScheduleAmount =>
  // SAFETY: op and value are both readable, but not checked to fit each other: a rule can hold a range under `is`, and the answer shows it as it is stored.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The contract has no form for an op and value that do not fit, and hiding the stored amount would misreport what the schedule posts.
  amount as ScheduleAmount;

export const toSchedule = (
  db: Db,
  schedule: LoadedSchedule,
  upcomingLength: string = DEFAULT_UPCOMING_SCHEDULE_DAYS,
  today: string = currentDay(),
): Schedule => {
  const date = schedule.date ?? schedule.nextDate ?? today;
  const category = setAction(schedule.actions, "category")?.value;
  const notes = setAction(schedule.actions, "notes")?.value;

  return {
    id: schedule.row.id,
    name: schedule.row.name,
    ruleId: schedule.row.ruleId,
    nextDate: schedule.nextDate,
    completed: schedule.row.completed,
    postsTransaction: schedule.row.postsTransaction,
    payeeId: schedule.payeeId,
    payee: nameOf(db, t.payees, schedule.payeeId),
    accountId: schedule.accountId,
    account: nameOf(db, t.accounts, schedule.accountId),
    amount: schedule.amount === null ? null : answeredAmount(schedule.amount),
    date: normalized(date),
    dateOp: schedule.dateOp,
    categoryId: Predicate.isString(category) ? category : null,
    notes: Predicate.isString(notes) ? notes : null,
    description: isRecurrence(date)
      ? getRecurringDescription(date, readSettings(db).dateFormat)
      : date,
    status: statusOf(db, schedule, upcomingLength, today),
  };
};

export const listSchedules = (
  book: Book,
  input: { readonly completed?: boolean; readonly upcomingLength?: string },
): Schedule[] => {
  const upcoming = upcomingOf(input.upcomingLength);
  const today = currentDay();

  return loadAll(book.db)
    .filter((each) => input.completed === undefined || each.row.completed === input.completed)
    .map((each) => toSchedule(book.db, each, upcoming, today))
    .toSorted(
      (a, b) =>
        Number(a.completed) - Number(b.completed) ||
        (a.nextDate ?? "").localeCompare(b.nextDate ?? "") ||
        (a.name ?? "").localeCompare(b.name ?? ""),
    );
};

export const getSchedule = (
  book: Book,
  input: { readonly id: string; readonly upcomingLength?: string },
): Schedule => toSchedule(book.db, loadById(book.db, input.id), upcomingOf(input.upcomingLength));

const normalizeName = (name: string | null | undefined) => {
  const trimmed = name?.trim();

  return trimmed === undefined || trimmed === "" ? null : trimmed;
};

const nameTaken = (db: Db, name: string, scheduleId: string | null) => {
  const found = db
    .select({ id: t.schedules.id })
    .from(t.schedules)
    .where(eq(t.schedules.name, name))
    .get();

  return found !== undefined && found.id !== scheduleId;
};

const insertRule = (
  db: Db,
  conditions: readonly StoredCondition[],
  actions: readonly StoredAction[],
): string => {
  const id = newId();
  db.insert(t.rules)
    .values({
      id,
      stage: "default",
      conditionsOp: "and",
      conditions: [...conditions],
      actions: [...actions],
      createdAt: nowMillis(),
    })
    .run();

  return id;
};

const writeNextDate = (db: Db, id: string, nextDate: string | null) =>
  db
    .update(t.schedules)
    .set({ nextDate: nextDate === null ? null : dayToInt(nextDate) })
    .where(eq(t.schedules.id, id))
    .run();

export const createScheduleRow = (
  db: Db,
  input: {
    readonly id?: string;
    readonly name?: string | null;
    readonly postsTransaction?: boolean;
    readonly conditions: readonly StoredCondition[];
    readonly actions?: readonly StoredAction[];
  },
  today: string = currentDay(),
): string => {
  const id = input.id ?? newId();
  const { date: dateCond } = extractScheduleConds(input.conditions);

  if (dateCond === null) {
    return invalid("A date condition is required to create a schedule");
  }

  if (!isDateValue(dateCond.value)) {
    return invalid("Date is required");
  }

  const dateValue = { op: dateCond.op, value: dateCond.value };

  const name = normalizeName(input.name);

  if (name !== null && nameTaken(db, name, id)) {
    invalid("Cannot create schedules with the same name");
  }

  const nextDate = getNextDateFrom(dateValue, today);

  const ruleId = insertRule(db, input.conditions, [
    ...(input.actions ?? []),
    { op: "link-schedule", value: id },
  ]);

  db.insert(t.schedules)
    .values({
      id,
      name,
      ruleId,
      nextDate: nextDate === null ? null : dayToInt(nextDate),
      completed: false,
      postsTransaction: input.postsTransaction ?? false,
      createdAt: nowMillis(),
    })
    .run();

  return id;
};

const fixRuleForSchedule = (db: Db, id: string, today: string): string => {
  const row = scheduleRow(db, id);

  const ruleId = insertRule(
    db,
    [
      { op: "isapprox", field: "date", value: today },
      { op: "isapprox", field: "amount", value: 0 },
    ],
    [{ op: "link-schedule", value: id }],
  );

  db.update(t.schedules).set({ ruleId }).where(eq(t.schedules.id, id)).run();
  db.delete(t.rules).where(eq(t.rules.id, row.ruleId)).run();

  return ruleId;
};

const dateAfter = (date: DateCondition, nextDate: string | null) =>
  nextDate === null ? null : getNextDateAfter(date, nextDate);

export const setNextDate = (
  db: Db,
  input: {
    readonly id: string;
    readonly conditions?: readonly StoredCondition[];
    readonly advance?: boolean;
  },
  today: string = currentDay(),
) => {
  const schedule = loadById(db, input.id);
  const conditions = input.conditions ?? schedule.conditions;
  const { date: dateCond } = extractScheduleConds(conditions);

  if (!isDateValue(dateCond?.value)) {
    return;
  }

  const date = { op: dateCond.op, value: dateCond.value };

  const next =
    input.advance === true ? dateAfter(date, schedule.nextDate) : getNextDateFrom(date, today);

  if (next !== null && next !== schedule.nextDate) {
    writeNextDate(db, input.id, next);
  }
};

const comparableDate = (conditions: readonly StoredCondition[]) => {
  const found = conditions.find((cond) => cond.field === "date");

  if (found === undefined) {
    return ruleValueOf({ value: {} });
  }

  const { type: _type, ...fields }: TypedCondition = found;
  const value = isRecurrence(fields.value) ? withDefaults(fields.value) : fields.value;

  return ruleValueOf({ value: { ...fields, value } });
};

const movesNextDate = (before: readonly StoredCondition[], after: readonly StoredCondition[]) =>
  !areScheduleConditionsEqual(
    extractScheduleConds(before).account,
    extractScheduleConds(after).account,
  ) || !areConditionValuesEqual(comparableDate(before), comparableDate(after));

interface ScheduleChange {
  readonly id: string;
  readonly name?: string | null | undefined;
  readonly postsTransaction?: boolean | undefined;
  readonly completed?: boolean | undefined;
  readonly conditions?: readonly StoredCondition[] | undefined;
  readonly actions?: readonly StoredAction[] | undefined;
  readonly resetNextDate?: boolean | undefined;
}

const updateScheduleRule = (
  db: Db,
  schedule: ScheduleRow,
  input: ScheduleChange,
  today: string,
) => {
  const rule = editableRule(
    schedule,
    ruleRow(db, schedule.ruleId) ?? defined(ruleRow(db, fixRuleForSchedule(db, input.id, today))),
  );

  const conditions =
    input.conditions === undefined
      ? rule.conditions
      : updateConditions(rule.conditions, input.conditions);

  const { date: dateCond } = extractScheduleConds(conditions);

  if (dateCond !== null && (dateCond.value === null || dateCond.value === undefined)) {
    invalid("Date is required");
  }

  const baseActions =
    input.actions === undefined
      ? rule.actions
      : [...input.actions, { op: "link-schedule" as const, value: input.id }];

  const actions = updateActions(conditions, baseActions) ?? baseActions;
  db.update(t.rules)
    .set({ conditions: [...conditions], actions: [...actions] })
    .where(eq(t.rules.id, rule.id))
    .run();

  if (input.resetNextDate === true || movesNextDate(rule.conditions, conditions)) {
    setNextDate(db, { id: input.id, conditions }, today);
  }
};

export const updateScheduleRow = (db: Db, input: ScheduleChange, today: string = currentDay()) => {
  const row = scheduleRow(db, input.id);
  const change: Partial<typeof t.schedules.$inferInsert> = {};

  if (input.name !== undefined) {
    change.name = normalizeName(input.name);

    if (change.name !== null && nameTaken(db, change.name, input.id)) {
      invalid("Cannot update schedules with the same name");
    }
  }

  if (input.postsTransaction !== undefined) {
    change.postsTransaction = input.postsTransaction;
  }

  if (input.completed !== undefined) {
    change.completed = input.completed;
  }

  if (input.conditions !== undefined || input.actions !== undefined) {
    updateScheduleRule(db, row, input, today);
  } else if (input.resetNextDate === true) {
    setNextDate(db, { id: input.id }, today);
  }

  if (Object.keys(change).length > 0) {
    db.update(t.schedules).set(change).where(eq(t.schedules.id, input.id)).run();
  }
};

export const deleteSchedule = (book: Book, id: string) => {
  const row = scheduleRow(book.db, id);
  book.db
    .update(t.transactions)
    .set({ scheduleId: null })
    .where(eq(t.transactions.scheduleId, id))
    .run();
  book.db.delete(t.schedules).where(eq(t.schedules.id, id)).run();
  book.db.delete(t.rules).where(eq(t.rules.id, row.ruleId)).run();

  return { deleted: id };
};

const payeeName = (db: Db, id: string | null) => nameOf(db, t.payees, id);

export const postTransactionForSchedule = (db: Db, id: string, date?: string): string | null => {
  const schedule = loadById(db, id);

  if (schedule.accountId === null) {
    return invalid("The schedule has no account to post to");
  }

  if (!schedule.entryKnown) {
    return invalid(
      `The schedule ${titleOf(schedule.row)} is stored in a form reeve cannot read, so it cannot be posted`,
    );
  }

  const day = date ?? schedule.nextDate;

  if (day === null) {
    return invalid("The schedule has no next date");
  }

  const set = (field: string) => setAction(schedule.actions, field);
  const category = set("category")?.value;
  const notes = set("notes")?.value;
  const amount = set("amount");

  return addEntry(db, {
    date: day,
    account: schedule.accountId,
    amount:
      amount !== undefined &&
      amount.template === undefined &&
      amount.formula === undefined &&
      Predicate.isNumber(amount.value)
        ? amount.value
        : getScheduledAmount(schedule.amount?.value),
    payee: payeeName(db, schedule.payeeId),
    category: Predicate.isString(category) ? category : null,
    transferAccount: null,
    splits: null,
    notes: Predicate.isString(notes) ? notes : null,
    cleared: set("cleared")?.value === true,
    importedPayee: null,
    importedId: null,
    scheduleId: id,
  });
};

const isRecurringSchedule = (schedule: LoadedSchedule) => isRecurrence(schedule.date);

const advanceRecurring = (db: Db, schedule: LoadedSchedule, today: string) => {
  if (!isRecurringSchedule(schedule)) {
    return null;
  }

  setNextDate(db, { id: schedule.row.id, advance: true }, today);
  const updated = loadById(db, schedule.row.id);

  return updated.nextDate === schedule.nextDate ? null : updated;
};

export const postScheduleTransaction = (
  book: Book,
  input: { readonly id: string; readonly today?: boolean },
): Transaction => {
  const schedule = loadById(book.db, input.id);
  const today = currentDay();

  const txId = postTransactionForSchedule(
    book.db,
    input.id,
    input.today === true ? today : undefined,
  );

  if (txId === null) {
    return invalid("A rule deleted the transaction");
  }

  advanceRecurring(book.db, schedule, today);

  return getTransaction(book.db, txId);
};

export interface AdvanceResult {
  readonly posted: string[];
  readonly advanced: string[];
  readonly completed: string[];
}

const accountClosed = (db: Db, id: string | null) =>
  id !== null &&
  (db.select({ closed: t.accounts.closed }).from(t.accounts).where(eq(t.accounts.id, id)).get()
    ?.closed ??
    true);

const postsAndOpen = (schedule: LoadedSchedule, status: ScheduleStatus) =>
  schedule.row.postsTransaction &&
  schedule.accountId !== null &&
  (status === "paid" || status === "due" || status === "missed");

interface AdvanceContext {
  readonly db: Db;
  readonly today: string;
  readonly upcomingLength: string;
  readonly result: AdvanceResult;
}

const postDue = (context: AdvanceContext, schedule: LoadedSchedule, first: ScheduleStatus) => {
  const { db, today, upcomingLength, result } = context;
  let current = schedule;
  let status = first;

  while (postsAndOpen(current, status)) {
    if (status !== "paid") {
      if (!current.entryKnown) {
        break;
      }

      const txId = postTransactionForSchedule(db, current.row.id);

      if (txId !== null) {
        result.posted.push(txId);
      }

      if (status === "due" || !isRecurringSchedule(current)) {
        break;
      }
    } else if (current.nextDate === today) {
      break;
    }

    const updated = advanceRecurring(db, current, today);

    if (updated === null) {
      break;
    }

    if (!result.advanced.includes(current.row.id)) {
      result.advanced.push(current.row.id);
    }

    current = updated;
    status = statusOf(db, current, upcomingLength, today);
  }
};

const settlePaid = ({ db, today, result }: AdvanceContext, schedule: LoadedSchedule) => {
  const { id } = schedule.row;

  if (isRecurringSchedule(schedule)) {
    setNextDate(db, { id }, today);

    if (loadById(db, id).nextDate !== schedule.nextDate) {
      result.advanced.push(id);
    }
  } else if (Predicate.isString(schedule.date) && schedule.date < today) {
    updateScheduleRow(db, { id, completed: true }, today);
    result.completed.push(id);
  }
};

export const advanceSchedules = (
  book: Book,
  today: string = currentDay(),
  upcomingLength: string = DEFAULT_UPCOMING_SCHEDULE_DAYS,
): AdvanceResult => {
  const { db } = book;
  const result: AdvanceResult = { posted: [], advanced: [], completed: [] };
  const context: AdvanceContext = { db, today, upcomingLength, result };

  const schedules = loadAll(db).filter(
    (each) => !each.row.completed && !accountClosed(db, each.accountId),
  );

  for (const schedule of schedules) {
    const status = statusOf(db, schedule, upcomingLength, today);

    if (postsAndOpen(schedule, status) && (status !== "paid" || isRecurringSchedule(schedule))) {
      postDue(context, schedule, status);
    } else if (status === "paid") {
      settlePaid(context, schedule);
    }
  }

  return result;
};

export const runSchedules = (book: Book, input: { readonly upcomingLength?: string }) =>
  advanceSchedules(book, currentDay(), upcomingOf(input.upcomingLength));

export const listScheduledTransactions = (
  book: Book,
  input: { readonly account?: string; readonly upcomingLength?: string },
): ScheduledTransaction[] => {
  const { db } = book;
  const upcoming = upcomingOf(input.upcomingLength);
  const today = currentDay();

  const schedules = loadAll(db).filter(
    (each) => input.account === undefined || each.accountId === input.account,
  );

  const statuses = new Map(
    schedules.map((each) => [each.row.id, statusOf(db, each, upcoming, today)]),
  );

  const byId = new Map(schedules.map((each) => [each.row.id, each]));

  const previews = computeSchedulePreviewTransactions(
    schedules.map((each) => ({
      id: each.row.id,
      nextDate: each.nextDate,
      completed: each.row.completed,
      conditions: each.conditions,
      amount: getScheduledAmount(each.amount?.value),
    })),
    statuses,
    upcoming,
    today,
  );

  return previews.map((preview) => {
    const schedule = defined(byId.get(preview.schedule));
    const category = setAction(schedule.actions, "category")?.value;
    const notes = setAction(schedule.actions, "notes")?.value;

    return {
      id: preview.id,
      scheduleId: preview.schedule,
      scheduleName: schedule.row.name,
      date: preview.date,
      accountId: schedule.accountId,
      payeeId: schedule.payeeId,
      payee: payeeName(db, schedule.payeeId),
      categoryId: Predicate.isString(category) ? category : null,
      notes: Predicate.isString(notes) ? notes : null,
      amount: preview.amount,
      status: defined(statuses.get(preview.schedule)),
      forceUpcoming: preview.forceUpcoming,
    };
  });
};

export interface ScheduleFieldsInput {
  readonly name?: string | null;
  readonly payee?: string | null;
  readonly account?: string | null;
  readonly amount?: number;
  readonly amountOp?: "is" | "isapprox" | "isbetween";
  readonly amountTo?: number;
  readonly postsTransaction?: boolean;
  readonly category?: string | null;
  readonly notes?: string | null;
  readonly date?: string;
  readonly dateOp?: "is" | "isapprox";
  readonly frequency?: Recurrence["frequency"] | null;
  readonly interval?: number;
  readonly patterns?: Recurrence["patterns"];
  readonly skipWeekend?: boolean;
  readonly weekendSolveMode?: "before" | "after";
  readonly endMode?: "never" | "after_n_occurrences" | "on_date";
  readonly endOccurrences?: number;
  readonly endDate?: string;
}

const RECURRENCE_KEYS = [
  "frequency",
  "interval",
  "patterns",
  "skipWeekend",
  "weekendSolveMode",
  "endMode",
  "endOccurrences",
  "endDate",
] as const;

const touchesDate = (input: ScheduleFieldsInput) =>
  input.date !== undefined ||
  input.dateOp !== undefined ||
  RECURRENCE_KEYS.some((key) => input[key] !== undefined);

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

const recurrenceGiven = (input: ScheduleFieldsInput) => {
  const given: Mutable<Partial<Omit<RecurConfig, "start" | "frequency">>> = {};

  if (input.interval !== undefined) {
    given.interval = input.interval;
  }

  if (input.patterns !== undefined) {
    given.patterns = input.patterns;
  }

  if (input.skipWeekend !== undefined) {
    given.skipWeekend = input.skipWeekend;
  }

  if (input.weekendSolveMode !== undefined) {
    given.weekendSolveMode = input.weekendSolveMode;
  }

  if (input.endMode !== undefined) {
    given.endMode = input.endMode;
  }

  if (input.endOccurrences !== undefined) {
    given.endOccurrences = input.endOccurrences;
  }

  if (input.endDate !== undefined) {
    given.endDate = input.endDate;
  }

  return given;
};

const recurrencePartsOf = (current: DateValue | null): Partial<RecurConfig> => {
  if (current === null) {
    return {};
  }

  return Predicate.isString(current) ? { start: current } : current;
};

const dateValueOf = (input: ScheduleFieldsInput, current: DateValue | null): DateValue => {
  const base = recurrencePartsOf(current);
  const start = input.date ?? base.start;

  if (start === undefined) {
    return invalid("Date is required");
  }

  const frequency = input.frequency === undefined ? base.frequency : input.frequency;

  if (frequency === null || frequency === undefined) {
    return start;
  }

  const config: Mutable<RecurConfig> = { ...base, start, frequency, ...recurrenceGiven(input) };
  config.interval ??= 1;

  if (config.skipWeekend === true) {
    config.weekendSolveMode ??= "after";
  }

  if (config.endMode === "after_n_occurrences" && !Predicate.isNumber(config.endOccurrences)) {
    invalid("Give endOccurrences with endMode after_n_occurrences");
  }

  if (config.endMode === "on_date" && !Predicate.isString(config.endDate)) {
    invalid("Give endDate with endMode on_date");
  }

  if (!Predicate.isNumber(config.interval) || config.interval < 1) {
    invalid("The interval is a whole number from 1");
  }

  return config;
};

const boundsOf = (amount: StoredAmount | null) => {
  if (amount?.op !== "isbetween") {
    return { low: amount?.value, high: undefined };
  }

  return Predicate.isNumber(amount.value)
    ? { low: undefined, high: undefined }
    : { low: amount.value.num1, high: amount.value.num2 };
};

const amountCondition = (
  input: ScheduleFieldsInput,
  current: StoredAmount | null,
): RuleCondition | null => {
  const op = input.amountOp ?? current?.op ?? "isapprox";
  const { low, high } = boundsOf(current);
  const value = input.amount ?? low;

  if (value === undefined) {
    return null;
  }

  if (op !== "isbetween") {
    return { op, field: "amount", value };
  }

  const to = input.amountTo ?? high;

  if (to === undefined) {
    return invalid("Give amountTo with amountOp isbetween");
  }

  const num1 = Predicate.isNumber(value) ? value : value.num1;

  return { op, field: "amount", value: { num1, num2: to } };
};

const checkAccount = (db: Db, id: string) => {
  const row =
    db.select().from(t.accounts).where(eq(t.accounts.id, id)).get() ?? notFound("account", id);

  if (row.type !== "asset" && row.type !== "liability") {
    invalid(`${row.name} is not an asset or liability account`);
  }
};

const checkCategory = (db: Db, id: string) => {
  const row =
    db.select().from(t.accounts).where(eq(t.accounts.id, id)).get() ?? notFound("category", id);

  if ((row.type !== "expense" && row.type !== "income") || row.system !== null) {
    invalid(`${row.name} is not a category`);
  }
};

const actionsOf = (
  db: Db,
  input: ScheduleFieldsInput,
  current: readonly StoredAction[],
): StoredAction[] | undefined => {
  if (input.category === undefined && input.notes === undefined) {
    return undefined;
  }

  let actions = current.filter((action) => action.op !== "link-schedule");

  const replace = (field: "category" | "notes", value: string | null | undefined) => {
    if (value === undefined) {
      return;
    }

    actions = actions.filter((action) => !isPlainSet(action, field));

    if (value !== null && value !== "") {
      actions.push({ op: "set", field, value });
    }
  };

  if (input.category !== undefined && input.category !== null) {
    checkCategory(db, input.category);
  }

  replace("category", input.category);
  replace("notes", input.notes);

  return actions;
};

const conditionsOf = (db: Db, input: ScheduleFieldsInput, current: LoadedSchedule | null) => {
  const conditions: RuleCondition[] = [];

  if (input.payee !== undefined) {
    const payee = payeeIdFor(db, input.payee);

    if (payee !== null) {
      conditions.push({ op: "is", field: "payee", value: payee });
    }
  }

  if (input.account !== undefined && input.account !== null) {
    checkAccount(db, input.account);
    conditions.push({ op: "is", field: "account", value: input.account });
  }

  if (input.amount !== undefined || input.amountOp !== undefined || input.amountTo !== undefined) {
    const amount = amountCondition(input, current?.amount ?? null);

    if (amount !== null) {
      conditions.push(amount);
    }
  }

  if (touchesDate(input)) {
    conditions.push({
      op: input.dateOp ?? current?.dateOp ?? "isapprox",
      field: "date",
      value: dateValueOf(input, current?.date ?? null),
    });
  }

  return conditions;
};

export const createSchedule = (
  book: Book,
  input: ScheduleFieldsInput & { readonly amount: number; readonly date: string },
): Schedule => {
  const id = createScheduleRow(book.db, {
    name: input.name ?? null,
    postsTransaction: input.postsTransaction ?? false,
    conditions: conditionsOf(book.db, input, null),
    actions: actionsOf(book.db, input, []) ?? [],
  });

  return toSchedule(book.db, loadById(book.db, id));
};

export const updateSchedule = (
  book: Book,
  input: ScheduleFieldsInput & {
    readonly id: string;
    readonly completed?: boolean;
    readonly resetNextDate?: boolean;
  },
): Schedule => {
  const { db } = book;
  const current = loadById(db, input.id);
  const conditions = conditionsOf(db, input, current);

  const cleared = current.conditions.filter(
    (cond) =>
      cond.op !== "is" ||
      !(
        (input.payee === null && cond.field === "payee") ||
        (input.account === null && cond.field === "account")
      ),
  );

  if (cleared.length !== current.conditions.length) {
    editableRule(current.row, defined(ruleRow(db, current.row.ruleId)));
    db.update(t.rules).set({ conditions: cleared }).where(eq(t.rules.id, current.row.ruleId)).run();
  }

  updateScheduleRow(db, {
    id: input.id,
    name: input.name,
    postsTransaction: input.postsTransaction,
    completed: input.completed,
    conditions: conditions.length > 0 ? conditions : undefined,
    actions: actionsOf(db, input, current.actions),
    resetNextDate: input.resetNextDate,
  });

  return toSchedule(db, loadById(db, input.id));
};

export const skipScheduleDate = (book: Book, id: string): Schedule => {
  setNextDate(book.db, { id, advance: true });

  return toSchedule(book.db, loadById(book.db, id));
};

export const completeSchedule = (book: Book, id: string): Schedule => {
  updateScheduleRow(book.db, { id, completed: true });

  return toSchedule(book.db, loadById(book.db, id));
};

export const restoreSchedule = (book: Book, id: string): Schedule => {
  updateScheduleRow(book.db, { id, completed: false, resetNextDate: true });

  return toSchedule(book.db, loadById(book.db, id));
};
