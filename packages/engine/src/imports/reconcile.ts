import type { ImportResult, ImportStatus } from "./types.ts";
import { addDays, dayToInt } from "@reeve/contract/rules";
import { and, eq, sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { payeeIdFor, payeeNamed } from "../ledger/payees.ts";
import { blankToNull, foldedName } from "../ledger/text.ts";
import {
  addEntry,
  draftFrom,
  entryOf,
  mergeTransactions,
  moneyLeftUndone,
  updateTransaction,
} from "../ledger/transactions.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import { runRules } from "../rules/run.ts";
import type { EntryContext } from "../rules/run.ts";
import { bestPairs } from "./best-pairs.ts";
import { titleCase } from "./title.ts";
import { defined } from "../defined.ts";
import { nowMillis } from "../clock.ts";
import { filled } from "./filled.ts";
import { changeRow } from "../db/change.ts";
import { balanceAccount } from "../ledger/account-row.ts";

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

const DAY = 86_400_000;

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
  readonly ruled: EntryDraft | null;
  match: Candidate | null;
  readonly fuzzy: readonly Candidate[];
  readonly refused: "dismissed" | "conflict" | "repeat" | null;
}

const seenLine = (db: Db, account: string, importedId: string) =>
  db
    .select({ amount: t.seenImports.amount })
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
  return {
    importedId:
      newId === null || idTakenByOther(db, ruled.account, existing, newId)
        ? existing.importedId
        : newId,
    importedPayee: keepsImportedPayee ? existing.importedPayee : filled(ruled.importedPayee),
    notes: filled(existing.notes) ?? filled(ruled.notes),
    cleared: existing.cleared || ruled.cleared,
  };
};

const mergeOf = (db: Db, existing: Candidate, current: EntryDraft, ruled: EntryDraft) => {
  const uncategorized =
    current.category === null && current.transferAccount === null && current.splits === null;
  const fields = mergedFields(db, existing, current, ruled);
  const takesPayee = existing.payeeId === null && ruled.payee !== null;
  const category = uncategorized ? ruled.category : null;
  const transferAccount = uncategorized ? ruled.transferAccount : null;
  const changes =
    fields.importedId !== existing.importedId ||
    fields.importedPayee !== existing.importedPayee ||
    fields.notes !== existing.notes ||
    fields.cleared !== existing.cleared ||
    takesPayee ||
    category !== null ||
    transferAccount !== null;
  return { ...fields, takesPayee, category, transferAccount, changes };
};

const sharedPayees = (steps: readonly Pick<Step, "ruled">[]) => {
  const keyOf = ({ ruled }: Pick<Step, "ruled">) => {
    const payee = blankToNull(ruled?.payee);
    return ruled === null || payee === null
      ? null
      : JSON.stringify([ruled.account, ruled.amount, foldedName(payee)]);
  };
  const counts = new Map<string | null, number>();
  for (const key of steps.map(keyOf)) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (step: Pick<Step, "ruled">) => {
    const key = keyOf(step);
    return key !== null && (counts.get(key) ?? 0) > 1;
  };
};

const matchRows = (
  db: Db,
  account: string,
  steps: readonly Omit<Step, "match" | "fuzzy" | "refused">[],
  strict: boolean,
  linked: boolean,
): Step[] => {
  const matched = new Set<string>();
  const inBatch = new Map<string, EntryDraft>();
  const matchedSteps = steps.map((step): Step => {
    const { ruled } = step;
    const none = { match: null, fuzzy: [], refused: null };
    if (ruled === null) {
      return { ...step, ...none };
    }
    if (ruled.importedId !== null) {
      const first = inBatch.get(ruled.importedId);
      if (first?.amount === ruled.amount && first.date === ruled.date) {
        return { ...step, ...none, refused: "repeat" };
      }
      if (first === undefined) {
        inBatch.set(ruled.importedId, ruled);
      }
      const known = matchById(db, account, ruled, ruled.importedId, linked);
      if (known !== null) {
        if (known.match !== null) {
          matched.add(known.match.id);
        }
        return { ...step, ...known, fuzzy: [] };
      }
    }
    const from = dayToInt(addDays(ruled.date, -FUZZY_DAYS));
    const to = dayToInt(addDays(ruled.date, FUZZY_DAYS));
    const fuzzy = inAccount(db, ruled.account)
      .where(
        and(
          sql`${t.transactions.date} BETWEEN ${from} AND ${to}`,
          eq(t.postings.amount, ruled.amount),
          strict && ruled.importedId !== null ? sql`${t.postings.importedId} IS NULL` : undefined,
        ),
      )
      .all()
      .toSorted((a, b) => compareFuzzyMatchCandidates(ruled.date, a, b));
    return { ...step, match: null, fuzzy, refused: null };
  });

  const isShared = sharedPayees(matchedSteps);
  const drafts = new Map<string, EntryDraft>();
  const pairs = matchedSteps.flatMap((step) => {
    const { fuzzy, ruled } = step;
    if (ruled === null) {
      return [];
    }
    const named = payeeNamed(db, ruled.payee);
    return fuzzy
      .filter((existing) => !matched.has(existing.id))
      .map((existing) => {
        const current = drafts.get(existing.postingId) ?? draftFrom(db, existing.id, ruled.account);
        drafts.set(existing.postingId, current);
        const isAlike = existing.payeeId === named || (existing.payeeId === null && isShared(step));
        const away = daysApart(ruled.date, existing) / DAY + (isAlike ? 0 : FUZZY_DAYS + 1);
        return {
          row: step,
          candidate: existing.id,
          marks: [
            ...Array.from({ length: 2 * (FUZZY_DAYS + 1) }, (_, rank) => rank === away),
            existing.reconciled || !mergeOf(db, existing, current, ruled).changes,
            filled(existing.notes) === filled(ruled.notes),
            existing.importedId === null,
          ],
        };
      });
  });
  for (const [step, id] of bestPairs(pairs)) {
    step.match = step.fuzzy.find((existing) => existing.id === id) ?? null;
  }
  return matchedSteps;
};

const mergeInto = (book: Book, existing: Candidate, ruled: EntryDraft, write: boolean): boolean => {
  const { db } = book;
  const { account } = ruled;
  const {
    category,
    changes,
    cleared,
    importedId,
    importedPayee,
    notes,
    takesPayee,
    transferAccount,
  } = mergeOf(db, existing, draftFrom(db, existing.id, account), ruled);
  if (!changes || !write) {
    return changes;
  }
  changeRow(db, t.transactions, existing.id, {
    importedPayee,
    notes,
    ...(takesPayee && { payeeId: payeeIdFor(db, ruled.payee) }),
  });
  changeRow(db, t.postings, existing.postingId, { importedId, cleared });

  if (transferAccount !== null) {
    updateTransaction(book, { id: existing.id, account, transferAccount, cleared });
    joinOtherLeg(book, existing.id, { ...ruled, transferAccount });
  } else if (category !== null) {
    updateTransaction(book, { id: existing.id, account, category, cleared });
  }
  return true;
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

const rememberLine = (db: Db, account: string, ruled: EntryDraft) => {
  if (ruled.importedId === null) {
    return;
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

export const importRows = (
  book: Book,
  account: string,
  rows: readonly RowToImport[],
  options: ImportOptions,
): ImportResult => {
  const { db } = book;
  balanceAccount(db, account);
  const write = !options.dryRun;
  const added: string[] = [];
  const updated: string[] = [];
  const skipped: string[] = [];
  const outcomes: { index: number; status: ImportStatus; transactionId: string | null }[] = [];
  const add = (row: RowToImport, draft: EntryDraft, ruled: EntryDraft | null) => {
    if (!write) {
      outcomes.push({ index: row.index, status: "new", transactionId: null });
      return;
    }
    const id = addEntry(db, draft, { context: lineContext(row) });
    if (id === null) {
      outcomes.push({ index: row.index, status: "skipped", transactionId: null });
    } else {
      added.push(id);
      outcomes.push({ index: row.index, status: "new", transactionId: id });
      if (ruled !== null) {
        rememberLine(db, account, ruled);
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
    }
    return { added, updated, skipped, rows: outcomes, dryRun: options.dryRun };
  }

  const steps = matchRows(
    db,
    account,
    rows.map((row) => {
      const draft = draftOf(account, row, options.titleCase);
      const ruled = runRules(db, draft, lineContext(row));
      return { row, draft, ruled: ruled === null ? null : moneyLeftUndone(db, draft, ruled) };
    }),
    options.strictIdChecking ?? true,
    options.linked ?? false,
  );

  for (const { row, draft, ruled, match, refused } of steps) {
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
      const changed = !match.reconciled && mergeInto(book, match, ruled, write);
      if (write) {
        rememberLine(db, account, ruled);
      }
      (changed ? updated : skipped).push(match.id);
      outcomes.push({
        index: row.index,
        status: changed ? "update" : "duplicate",
        transactionId: match.id,
      });
      continue;
    }
    add(row, draft, ruled);
  }
  return { added, updated, skipped, rows: outcomes, dryRun: options.dryRun };
};
