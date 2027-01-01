import { intToDay } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import { isBalance, isCategory } from "../ledger/account-row.ts";
import { counterpartyOfKept } from "../bank/rows.ts";
import type { Db } from "../db/open.ts";
import { conditionsHold } from "./condition.ts";
import type { Condition } from "./condition.ts";
import type { RuleTransaction } from "./value.ts";
import { defined } from "../defined.ts";
import { atOnce } from "../slices.ts";
import type { Slices } from "../slices.ts";

export interface RegisterMatch {
  readonly transactionId: string;
  readonly postingId: string;
  readonly accountId: string;
}

interface PostingRow {
  readonly transaction_id: string;
  readonly posting_id: string;
  readonly account_id: string;
  readonly type: string;
  readonly account_name: string;
  readonly on_budget: number;
  readonly system: string | null;
  readonly group_id: string | null;
  readonly group_name: string | null;
  readonly amount: number;
  readonly memo: string | null;
  readonly cleared: number;
  readonly reconciled: number;
  readonly date: number;
  readonly created_at: number;
  readonly payee_id: string | null;
  readonly payee_name: string | null;
  readonly imported_payee: string | null;
  readonly notes: string | null;
  readonly schedule_id: string | null;
  readonly kept_line: string | null;
}

const counterpartyOf = (line: string | null | undefined) =>
  line === null || line === undefined ? null : counterpartyOfKept(line);

export const keptCounterparty = (db: Db, account: string, importedId: string | null) =>
  importedId === null
    ? null
    : counterpartyOf(
        db.get<{ readonly line: string | null }>(
          sql`SELECT line FROM seen_imports WHERE account_id = ${account} AND imported_id = ${importedId}`,
        )?.line,
      );

const lineOf = (row: PostingRow) => {
  const balance = isBalance(row);
  const category = isCategory(row) ? row : null;

  return {
    amount: -row.amount,
    category: category?.account_id ?? null,
    categoryName: category?.account_name ?? null,
    group: category?.group_id ?? null,
    groupName: category?.group_name ?? null,
    transfer: balance,
    notes: row.memo,
  };
};

interface RegisterEntry {
  readonly match: RegisterMatch;
  readonly rows: RuleTransaction[];
}

interface Only {
  readonly account?: string;
  readonly transaction?: string;
}

const registerInSlices = function* registerInSlices(db: Db, only: Only): Slices<RegisterEntry[]> {
  const { account, transaction } = only;
  const postings = db.all<PostingRow>(
    sql`SELECT p.transaction_id, p.id AS posting_id, p.account_id, a.type,
         a.name AS account_name, a.on_budget, a.system, a.group_id, g.name AS group_name,
         p.amount, p.memo, p.cleared, p.reconciled, t.date, t.created_at, t.payee_id,
         pe.name AS payee_name, t.imported_payee, t.notes, t.schedule_id, s.line AS kept_line
       FROM postings p
       JOIN transactions t ON t.id = p.transaction_id
       JOIN accounts a ON a.id = p.account_id
       LEFT JOIN seen_imports s ON s.account_id = p.account_id AND s.imported_id = p.imported_id
       LEFT JOIN category_groups g ON g.id = a.group_id
       LEFT JOIN payees pe ON pe.id = t.payee_id
       WHERE ${transaction === undefined ? sql`1` : sql`t.id = ${transaction}`}
       ORDER BY t.date DESC, t.created_at DESC, t.rowid DESC, p.sort_order DESC, p.rowid DESC`,
  );
  const byTransaction = Map.groupBy(postings, (row) => row.transaction_id);
  const result: RegisterEntry[] = [];
  for (const own of postings) {
    yield;
    if (!isBalance(own) || (account !== undefined && own.account_id !== account)) {
      continue;
    }
    const others = defined(byTransaction.get(own.transaction_id)).filter((row) => row !== own);
    const lines = others.map(lineOf);
    const base = {
      id: own.transaction_id,
      date: intToDay(own.date),
      account: own.account_id,
      payee: own.payee_id,
      payee_name: own.payee_name,
      imported_payee: own.imported_payee,
      counterparty_account: counterpartyOf(own.kept_line),
      cleared: own.cleared === 1,
      reconciled: own.reconciled === 1,
      schedule: own.schedule_id,
      _account: { offbudget: own.on_budget === 1 ? 0 : 1 },
      _names: { account: own.account_name, payee: own.payee_name },
    };

    const rows =
      lines.length === 1
        ? [
            {
              ...base,
              amount: own.amount,
              notes: own.notes,
              category: defined(lines[0]).category,
              category_group: defined(lines[0]).group,
              transfer: defined(lines[0]).transfer,
              parent: false,
              _names: {
                ...base._names,
                category: defined(lines[0]).categoryName,
                category_group: defined(lines[0]).groupName,
              },
            },
          ]
        : lines.map((line) => ({
            ...base,
            amount: line.amount,
            notes: line.notes,
            category: line.category,
            category_group: line.group,
            transfer: line.transfer,
            parent: false,
            is_child: true,
            _names: { ...base._names, category: line.categoryName, category_group: line.groupName },
          }));

    result.push({
      match: {
        transactionId: own.transaction_id,
        postingId: own.posting_id,
        accountId: own.account_id,
      },
      rows,
    });
  }
  return result;
};

export const registerTransactions = (db: Db, only: Only = {}): RegisterEntry[] =>
  atOnce(registerInSlices(db, only));

export const rowMatches = (
  rows: readonly RuleTransaction[],
  conditions: readonly Condition[],
  conditionsOp: "and" | "or",
) => rows.some((row) => conditionsHold(conditions, conditionsOp, row));

export const matchingInSlices = function* matchingInSlices(
  db: Db,
  conditions: readonly Condition[],
  conditionsOp: "and" | "or",
  account?: string,
): Slices<RegisterMatch[]> {
  if (conditions.length === 0) {
    return [];
  }
  const found: RegisterMatch[] = [];
  const only = account === undefined ? {} : { account };
  for (const { match, rows } of yield* registerInSlices(db, only)) {
    yield;
    if (rowMatches(rows, conditions, conditionsOp)) {
      found.push(match);
    }
  }
  return found;
};

export const matchingRows = (...given: Parameters<typeof matchingInSlices>): RegisterMatch[] =>
  atOnce(matchingInSlices(...given));
