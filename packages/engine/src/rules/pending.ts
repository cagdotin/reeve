import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { draftFrom, updateTransaction } from "../ledger/transactions.ts";
import { keptCounterparty } from "./query.ts";
import { runRulesOn } from "./run.ts";
import { loadRules } from "./store.ts";
import {
  fromRuleTransaction,
  toRuleTransaction,
  useBookFormulaPreferences,
} from "./transaction.ts";
import type { BookInput } from "../handler.ts";

export interface PendingCategory {
  readonly id: string;
  readonly account: string;
  readonly category: string;
}

type PendingScope = BookInput<"pending_rule_categories"> & {
  readonly ids?: readonly string[];
  readonly payee?: string;
};

interface Candidate {
  readonly transaction_id: string;
  readonly account_id: string;
  readonly reconciled: number;
}

const candidates = (book: Book, scope: PendingScope): Candidate[] => {
  if (scope.ids?.length === 0 || scope.onBudget === false) {
    return [];
  }
  const ids = scope.ids === undefined ? sql`1` : sql`t.id IN ${scope.ids}`;
  const account = scope.account === undefined ? sql`1` : sql`p.account_id = ${scope.account}`;
  const payee = scope.payee === undefined ? sql`1` : sql`t.payee_id = ${scope.payee}`;
  return book.db.all<Candidate>(
    sql`SELECT p.transaction_id, p.account_id, p.reconciled
       FROM accounts c
       JOIN postings u ON u.account_id = c.id
       JOIN transactions t ON t.id = u.transaction_id
       JOIN postings p ON p.transaction_id = t.id AND p.id <> u.id
       JOIN accounts a ON a.id = p.account_id
       WHERE c.system = 'uncategorized'
         AND a.type IN ('asset', 'liability') AND a.on_budget = 1 AND ${ids} AND ${account} AND ${payee}
         AND (SELECT count(*) FROM postings q WHERE q.transaction_id = t.id) = 2
       ORDER BY t.date DESC, t.created_at DESC`,
  );
};

export const pendingCategories = (book: Book, scope: PendingScope): PendingCategory[] => {
  const { db } = book;
  const found = candidates(book, scope);
  if (found.length === 0) {
    return [];
  }
  const rules = loadRules(db).map((each) => each.rule);
  if (rules.length === 0) {
    return [];
  }
  useBookFormulaPreferences(db);
  return found.flatMap((row) => {
    const entry = draftFrom(db, row.transaction_id, row.account_id);
    const original = toRuleTransaction(db, entry, {
      id: row.transaction_id,
      reconciled: row.reconciled === 1,
      counterpartyAccount: keptCounterparty(db, row.account_id, entry.importedId),
    });
    const after = fromRuleTransaction(db, entry, runRulesOn(db, original, rules), original);
    return after === null ||
      after.category === null ||
      after.splits !== null ||
      after.transferAccount !== null
      ? []
      : [{ id: row.transaction_id, account: row.account_id, category: after.category }];
  });
};

export const fillRuleCategories = (book: Book, scope: PendingScope): string[] =>
  pendingCategories(book, scope).map(({ id, account, category }) => {
    updateTransaction(book, { id, account, category }, { learn: false });
    return id;
  });
