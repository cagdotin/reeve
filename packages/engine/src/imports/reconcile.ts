import { settle } from "../receipts/compatibility.ts";
import type { ImportResult, ImportStatus } from "./types.ts";
import { addDays, dayToInt, intToDay } from "@reeve/contract/rules";
import { and, eq, sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { payeeIdFor, payeeNamed } from "../ledger/payees.ts";
import { blankToNull } from "../ledger/text.ts";
import {
  addEntry,
  draftFrom,
  entryOf,
  mergeTransactions,
  moneyLeftUndone,
  updateTransaction,
} from "../ledger/transactions.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import { learnCategories } from "../rules/learn.ts";
import { rulesToRun, runRules } from "../rules/run.ts";
import type { EntryContext } from "../rules/run.ts";
import { pairClosest } from "./closest.ts";
import { importedRows, isSameLine, referenceOf } from "./imported-rows.ts";
import type { ImportedRows } from "./imported-rows.ts";
import { titleCase } from "./title.ts";
import { defined } from "../defined.ts";
import { atOnce } from "../slices.ts";
import type { Slices } from "../slices.ts";
import { nowMillis } from "../clock.ts";
import { filled } from "./filled.ts";
import { changeRow } from "../db/change.ts";
import { balanceAccount } from "../ledger/account-row.ts";
import { markPosting } from "../ledger/postings.ts";

export interface RowToImport {
  readonly index: number;
  readonly date: string;
  readonly amount: number;
  readonly payee?: string | null;
  readonly importedPayee?: string | null;
  readonly notes?: string | null;
  readonly category?: string | null;
  readonly importedId?: string | null;
  readonly counterpartyAccount?: string | null;
  readonly cleared?: boolean;
  readonly skip?: boolean;
  readonly forceAdd?: boolean;
}

export interface ImportOptions {
  readonly reconcile: boolean;
  readonly dryRun: boolean;
  readonly titleCase: boolean;
  readonly strictIdChecking?: boolean;
  readonly linked?: boolean;
}

interface Candidate {
  readonly id: string;
  readonly postingId: string;
  readonly amount: number;
  readonly date: number;
  readonly importedId: string | null;
  readonly importedPayee: string | null;
  readonly payeeId: string | null;
  readonly notes: string | null;
  readonly cleared: boolean;
  readonly reconciled: boolean;
}

const FUZZY_DAYS = 7;

const candidateColumns = {
  id: t.transactions.id,
  postingId: t.postings.id,
  amount: t.postings.amount,
  date: t.transactions.date,
  importedId: t.postings.importedId,
  importedPayee: t.transactions.importedPayee,
  payeeId: t.transactions.payeeId,
  notes: t.transactions.notes,
  cleared: t.postings.cleared,
  reconciled: t.postings.reconciled,
};

const inAccount = (db: Db, account: string) =>
  db
    .select(candidateColumns)
    .from(t.transactions)
    .innerJoin(
      t.postings,
      and(eq(t.postings.transactionId, t.transactions.id), eq(t.postings.accountId, account)),
    );

const toUtcDay = (day: number) =>
  Date.UTC(Math.floor(day / 10_000), (Math.floor(day / 100) % 100) - 1, day % 100);

const daysApart = (date: string, candidate: { readonly date: number }) =>
  Math.abs(toUtcDay(dayToInt(date)) - toUtcDay(candidate.date));

export const compareFuzzyMatchCandidates = (
  date: string,
  a: { readonly date: number; readonly importedId: string | null },
  b: { readonly date: number; readonly importedId: string | null },
): number =>
  daysApart(date, a) - daysApart(date, b) ||
  Number(a.importedId !== null) - Number(b.importedId !== null);

const normalizedPayee = (name: string | null | undefined, title: boolean): string | null => {
  const payee = blankToNull(name);
  return payee !== null && title ? titleCase(payee) : payee;
};

const draftOf = (account: string, row: RowToImport, title: boolean): EntryDraft => {
  const payee = normalizedPayee(row.payee, title);
  return entryOf({
    date: row.date,
    account,
    amount: row.amount,
    payee,
    category: row.category,
    notes: filled(row.notes),
    cleared: row.cleared ?? true,
    importedPayee: filled((filled(row.importedPayee) ?? payee)?.trim()),
    importedId: filled(row.importedId),
  });
};

const lineContext = (row: RowToImport): EntryContext => ({
  counterpartyAccount: row.counterpartyAccount ?? null,
});

interface Step {
  readonly row: RowToImport;
  readonly draft: EntryDraft;
  ruled: EntryDraft | null;
  match: Candidate | null;
  isKnown: boolean;
  refused: "dismissed" | "conflict" | "repeat" | null;
}

const seenLine = (db: Db, account: string, importedId: string) =>
  db
    .select({
      amount: t.seenImports.amount,
      date: t.seenImports.date,
      payee: t.seenImports.payee,
    })
    .from(t.seenImports)
    .where(and(eq(t.seenImports.accountId, account), eq(t.seenImports.importedId, importedId)))
    .get();

type ById = Pick<Step, "match" | "refused">;

const matchById = (
  db: Db,
  account: string,
  ruled: EntryDraft,
  importedId: string,
  linked: boolean,
): ById | null => {
  const held =
    inAccount(db, ruled.account).where(eq(t.postings.importedId, importedId)).get() ?? null;
  const isOfThisAccount = ruled.account === account;
  if (held !== null && (held.amount === ruled.amount || (isOfThisAccount && !linked))) {
    return { match: held, refused: null };
  }
  if (held !== null && isOfThisAccount) {
    return { match: null, refused: "conflict" };
  }
  const seen = linked ? seenLine(db, account, importedId) : undefined;
  if (seen === undefined) {
    return null;
  }
  const hasAnotherAmount = held !== null && seen.amount !== ruled.amount;
  return { match: null, refused: hasAnotherAmount ? "conflict" : "dismissed" };
};

const idTakenByOther = (db: Db, account: string, existing: Candidate, importedId: string) =>
  db
    .select({ id: t.postings.id })
    .from(t.postings)
    .where(and(eq(t.postings.accountId, account), eq(t.postings.importedId, importedId)))
    .all()
    .some((posting) => posting.id !== existing.postingId);

const mergedFields = (db: Db, existing: Candidate, current: EntryDraft, ruled: EntryDraft) => {
  const newId = filled(ruled.importedId);
  const keepsImportedPayee = current.transferAccount !== null && existing.importedPayee !== null;
  const takesId =
    newId !== null &&
    (existing.importedId === null || isSameLine(existing.importedId, newId)) &&
    !idTakenByOther(db, ruled.account, existing, newId);
  return {
    importedId: takesId ? newId : existing.importedId,
    importedPayee: keepsImportedPayee ? existing.importedPayee : filled(ruled.importedPayee),
    notes: filled(existing.notes) ?? filled(ruled.notes),
    cleared: existing.cleared || ruled.cleared,
  };
};

const asItCame = (existing: Candidate, draft: EntryDraft, ruled: EntryDraft): EntryDraft => ({
  ...ruled,
  payee: draft.payee === null ? null : ruled.payee,
  importedPayee: existing.importedPayee ?? draft.importedPayee,
  notes: filled(ruled.notes) === null ? null : draft.notes,
  cleared: draft.cleared && ruled.cleared,
  category: draft.category,
  transferAccount: draft.transferAccount,
  splits: draft.splits,
});

type Ruled = Step & { ruled: EntryDraft };

const isRuled = (step: Step): step is Ruled => step.ruled !== null;

const storedId = (db: Db, account: string, ruled: EntryDraft, importedId: string): string => {
  const reference = referenceOf(importedId);
  if (reference === importedId || seenLine(db, account, importedId) !== undefined) {
    return importedId;
  }
  const seen = seenLine(db, account, reference);
  const isThisLine =
    seen?.amount === ruled.amount &&
    seen.date === dayToInt(ruled.date) &&
    seen.payee === ruled.payee;
  return isThisLine ? reference : importedId;
};

const matchByIds = function* matchByIds(
  db: Db,
  account: string,
  steps: readonly Ruled[],
  linked: boolean,
): Slices<Ruled[]> {
  const inBatch = new Map<string, EntryDraft>();
  const unmatched: Ruled[] = [];
  for (const step of steps) {
    yield;
    const { ruled } = step;
    const { importedId } = ruled;
    if (importedId === null) {
      unmatched.push(step);
      continue;
    }
    const first = inBatch.get(importedId);
    if (first?.amount === ruled.amount && first.date === ruled.date) {
      step.refused = "repeat";
      continue;
    }
    if (first === undefined) {
      inBatch.set(importedId, ruled);
    }
    const known = matchById(db, account, ruled, storedId(db, account, ruled, importedId), linked);
    step.match = known?.match ?? null;
    step.refused = known?.refused ?? null;
    if (known === null) {
      unmatched.push(step);
    }
  }
  return unmatched;
};

const pairGroup = (
  db: Db,
  group: readonly Ruled[],
  open: readonly Candidate[],
  earlier: ImportedRows,
  strict: boolean,
) => {
  const pairs = pairClosest(
    group.map((step) => ({
      step,
      date: step.ruled.date,
      payeeId: payeeNamed(db, step.ruled.payee),
      notes: filled(step.ruled.notes),
    })),
    open.map((existing) => ({
      existing,
      date: intToDay(existing.date),
      payeeId: existing.payeeId,
      notes: filled(existing.notes),
    })),
    {
      days: FUZZY_DAYS,
      fits: ({ step }, { existing }) =>
        earlier.isOpenTo(existing.id, step.ruled.account, step.row) &&
        !(strict && step.ruled.importedId !== null && existing.importedId !== null),
    },
  );
  for (const [{ step }, { existing }] of pairs) {
    step.match = existing;
  }
};

const matchClosest = function* matchClosest(
  db: Db,
  steps: readonly Ruled[],
  taken: ReadonlySet<string>,
  earlier: ImportedRows,
  strict: boolean,
): Slices<void> {
  for (const [account, landing] of Map.groupBy(steps, ({ ruled }) => ruled.account)) {
    const days = landing.map(({ ruled }) => ruled.date).toSorted();
    const from = dayToInt(addDays(defined(days[0]), -FUZZY_DAYS));
    const to = dayToInt(addDays(defined(days.at(-1)), FUZZY_DAYS));
    const open = inAccount(db, account)
      .where(sql`${t.transactions.date} BETWEEN ${from} AND ${to}`)
      .orderBy(sql`${t.postings.importedId} IS NOT NULL, ${t.postings}.rowid`)
      .all()
      .filter(({ id }) => !taken.has(id));
    const candidates = Map.groupBy(open, ({ amount }) => amount);
    for (const [amount, group] of Map.groupBy(landing, ({ ruled }) => ruled.amount)) {
      pairGroup(db, group, candidates.get(amount) ?? [], earlier, strict);
      yield;
    }
  }
};

const recordedMatch = (db: Db, id: string, ruled: EntryDraft): Candidate | null =>
  inAccount(db, ruled.account)
    .where(and(eq(t.postings.transactionId, id), eq(t.postings.amount, ruled.amount)))
    .get() ?? null;

const matchRows = function* matchRows(
  db: Db,
  account: string,
  steps: readonly Step[],
  earlier: ImportedRows,
  options: { readonly strict: boolean; readonly linked: boolean },
): Slices<void> {
  const withoutId = yield* matchByIds(db, account, steps.filter(isRuled), options.linked);
  const taken = new Set(steps.flatMap(({ match }) => (match === null ? [] : [match.id])));
  const unknown: Ruled[] = [];
  for (const step of withoutId) {
    yield;
    const { row, ruled } = step;
    step.match = earlier.find(ruled.account, row, (id) =>
      ruled.importedId === null && taken.has(id) ? null : recordedMatch(db, id, ruled),
    );
    const heldId = step.match?.importedId ?? null;
    if (heldId !== null && ruled.importedId === referenceOf(heldId)) {
      step.ruled = { ...ruled, importedId: heldId };
    }
    if (step.match === null) {
      unknown.push(step);
    }
  }
  for (const step of steps) {
    if (step.match !== null) {
      step.isKnown = true;
      taken.add(step.match.id);
    }
  }
  yield* matchClosest(db, unknown, taken, earlier, options.strict);
};

interface Merged {
  readonly changed: boolean;
  readonly learned: boolean;
}

const mergeInto = (book: Book, existing: Candidate, ruled: EntryDraft, write: boolean): Merged => {
  const { db } = book;
  const { account } = ruled;
  const current = draftFrom(db, existing.id, account);
  const uncategorized =
    current.category === null && current.transferAccount === null && current.splits === null;
  const merged = mergedFields(db, existing, current, ruled);
  const { importedId, importedPayee, notes, cleared } = merged;
  const takesPayee = existing.payeeId === null && ruled.payee !== null;
  const category = uncategorized ? ruled.category : null;
  const transferAccount = uncategorized ? ruled.transferAccount : null;
  const changed =
    importedId !== existing.importedId ||
    importedPayee !== existing.importedPayee ||
    notes !== filled(existing.notes) ||
    cleared !== existing.cleared ||
    takesPayee ||
    category !== null ||
    transferAccount !== null;
  if (!changed || !write) {
    return { changed, learned: false };
  }
  changeRow(db, t.transactions, existing.id, {
    importedPayee,
    notes,
    ...(takesPayee && { payeeId: payeeIdFor(db, ruled.payee) }),
  });
  markPosting(db, existing.postingId, { importedId, cleared });

  if (transferAccount !== null) {
    updateTransaction(book, { id: existing.id, account, transferAccount, cleared });
    joinOtherLeg(book, existing.id, { ...ruled, transferAccount });
  } else if (category !== null) {
    updateTransaction(book, { id: existing.id, account, category, cleared }, { learn: false });
    return { changed, learned: learnCategories(db, [existing.id]) };
  }
  return { changed, learned: false };
};

export const joinOtherLeg = (book: Book, id: string, ruled: EntryDraft): string | null => {
  if (ruled.transferAccount === null) {
    return null;
  }
  const { db } = book;
  const from = dayToInt(addDays(ruled.date, -FUZZY_DAYS));
  const to = dayToInt(addDays(ruled.date, FUZZY_DAYS));
  const other = inAccount(db, ruled.transferAccount)
    .where(
      and(
        sql`${t.transactions.date} BETWEEN ${from} AND ${to}`,
        eq(t.postings.amount, -ruled.amount),
      ),
    )
    .all()
    .filter((candidate) => candidate.id !== id)
    .toSorted((a, b) => compareFuzzyMatchCandidates(ruled.date, a, b))
    .find((candidate) => {
      const draft = draftFrom(db, candidate.id, defined(ruled.transferAccount));
      return draft.category === null && draft.transferAccount === null && draft.splits === null;
    });
  if (other === undefined) {
    return null;
  }
  mergeTransactions(book, { keep: id, drop: other.id });
  return other.id;
};

const rememberLine = (db: Db, account: string, ruled: EntryDraft, was: string | null = null) => {
  if (ruled.importedId === null) {
    return;
  }
  if (was !== null && was !== ruled.importedId && isSameLine(was, ruled.importedId)) {
    db.delete(t.seenImports)
      .where(and(eq(t.seenImports.accountId, account), eq(t.seenImports.importedId, was)))
      .run();
  }
  db.insert(t.seenImports)
    .values({
      accountId: account,
      importedId: ruled.importedId,
      date: dayToInt(ruled.date),
      amount: ruled.amount,
      payee: ruled.payee,
      firstSeenAt: nowMillis(),
    })
    .onConflictDoNothing()
    .run();
};

const importEach = function* importEach(
  book: Book,
  account: string,
  rows: readonly RowToImport[],
  options: ImportOptions,
): Slices<ImportResult> {
  const { db } = book;
  balanceAccount(db, account);
  const write = !options.dryRun;
  const added: string[] = [];
  const updated: string[] = [];
  const skipped: string[] = [];
  const outcomes: { index: number; status: ImportStatus; transactionId: string | null }[] = [];
  const earlier = importedRows(db);
  const merged = new Set<string>();
  let rules = rulesToRun(db);
  const add = (row: RowToImport, draft: EntryDraft, ruled: EntryDraft | null) => {
    if (!write) {
      outcomes.push({ index: row.index, status: "new", transactionId: null });
      return;
    }
    const id = addEntry(db, draft, { context: lineContext(row), rules });
    if (id === null) {
      outcomes.push({ index: row.index, status: "skipped", transactionId: null });
    } else {
      added.push(id);
      outcomes.push({ index: row.index, status: "new", transactionId: id });
      if (ruled !== null) {
        rememberLine(db, account, ruled);
        earlier.add(ruled.account, row, id);
        joinOtherLeg(book, id, ruled);
      }
    }
  };

  if (!options.reconcile) {
    for (const row of rows) {
      if (row.skip === true) {
        outcomes.push({ index: row.index, status: "skipped", transactionId: null });
      } else {
        const draft = draftOf(account, row, false);
        add(row, draft, draft);
      }
      yield;
    }
    return { added, updated, skipped, rows: outcomes, dryRun: options.dryRun };
  }

  const steps: Step[] = [];
  for (const row of rows) {
    const draft = draftOf(account, row, options.titleCase);
    const ruled = runRules(db, draft, lineContext(row), { rules });
    steps.push({
      row,
      draft,
      ruled: ruled === null ? null : moneyLeftUndone(db, draft, ruled),
      match: null,
      isKnown: false,
      refused: null,
    });
    yield;
  }
  yield* matchRows(db, account, steps, earlier, {
    strict: options.strictIdChecking ?? true,
    linked: options.linked ?? false,
  });

  const merge = ({ draft, isKnown, row }: Step, ruled: EntryDraft, match: Candidate) => {
    const isOpen = !match.reconciled && !merged.has(match.id);
    const { changed, learned } = isOpen
      ? mergeInto(book, match, isKnown ? asItCame(match, draft, ruled) : ruled, write)
      : { changed: false, learned: false };
    if (learned) {
      rules = rulesToRun(db);
    }
    merged.add(match.id);
    if (write) {
      rememberLine(db, account, ruled, match.importedId);
      earlier.add(ruled.account, row, match.id);
    }
    (changed ? updated : skipped).push(match.id);
    outcomes.push({
      index: row.index,
      status: changed ? "update" : "duplicate",
      transactionId: match.id,
    });
  };

  for (const step of steps) {
    const { row, draft, ruled, match, refused } = step;
    yield;
    if (row.skip === true || ruled === null) {
      outcomes.push({ index: row.index, status: "skipped", transactionId: match?.id ?? null });
      continue;
    }

    if (refused !== null && row.forceAdd !== true) {
      outcomes.push({
        index: row.index,
        status: refused === "repeat" ? "duplicate" : refused,
        transactionId: null,
      });
      continue;
    }

    if (match !== null && row.forceAdd !== true) {
      merge(step, ruled, match);
      continue;
    }
    add(row, draft, ruled);
  }
  if (write && added.length + updated.length === 0) {
    earlier.leaveOutOfUndo();
  }
  return { added, updated, skipped, rows: outcomes, dryRun: options.dryRun };
};

export const importInSlices = function* importInSlices(
  ...given: Parameters<typeof importEach>
): Slices<ImportResult> {
  const result = yield* importEach(...given);
  if (!result.dryRun) {
    settle(given[0], {
      transactions: [...result.added, ...result.updated],
      retryWaiting: true,
    });
  }
  return result;
};

export const importRows = (...given: Parameters<typeof importInSlices>): ImportResult =>
  atOnce(importInSlices(...given));
