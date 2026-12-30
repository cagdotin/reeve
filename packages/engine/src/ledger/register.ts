import type { Counterpart, RegisterPage, RegisterRow, SplitLine } from "@reeve/contract";
import { dayToInt, intToDay } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { defined } from "../defined.ts";
import { inList } from "./sql.ts";

export interface RegisterQuery {
  readonly account?: string;
  readonly accounts?: readonly string[];
  readonly categories?: readonly string[];
  readonly payees?: readonly string[];
  readonly status?: readonly ("uncleared" | "cleared" | "reconciled")[];
  readonly from?: string;
  readonly to?: string;
  readonly query?: string;
  readonly uncategorized?: boolean;
  readonly onBudget?: boolean;
  readonly ids?: readonly string[];
  readonly limit?: number;
  readonly offset?: number;
}

interface Row {
  readonly transaction_id: string;
  readonly posting_id: string;
  readonly account_id: string;
  readonly account_name: string;
  readonly date: number;
  readonly payee_id: string | null;
  readonly payee: string | null;
  readonly notes: string | null;
  readonly amount: number;
  readonly cleared: number;
  readonly reconciled: number;
  readonly schedule_id: string | null;
  readonly balance: number | null;
}

interface OtherPosting {
  readonly transaction_id: string;
  readonly id: string;
  readonly account_id: string;
  readonly name: string;
  readonly type: string;
  readonly system: string | null;
  readonly amount: number;
  readonly memo: string | null;
  readonly category_id: string | null;
  readonly category_name: string | null;
}

const kindOf = (other: OtherPosting): SplitLine["kind"] => {
  if (other.system === "uncategorized") {
    return "uncategorized";
  }

  if (other.type === "expense" || other.type === "income") {
    return "category";
  }

  if (other.type === "asset" || other.type === "liability") {
    return "transfer";
  }

  return "other";
};

const counterpartOf = (others: readonly OtherPosting[]): Counterpart => {
  if (others.length !== 1) {
    return { kind: "split", count: others.length };
  }

  const other = defined(others[0]);
  const kind = kindOf(other);

  if (kind === "uncategorized") {
    return { kind };
  }

  return { kind, id: other.account_id, name: other.name };
};

const splitsOf = (others: readonly OtherPosting[]): SplitLine[] => {
  if (others.length > 1) {
    return others.map((posting) => ({
      postingId: posting.id,
      accountId: posting.account_id,
      name: posting.name,
      kind: kindOf(posting),
      amount: -posting.amount,
      memo: posting.memo,
    }));
  }

  return others.flatMap((posting): SplitLine[] =>
    posting.category_id === null
      ? []
      : [
          {
            postingId: posting.id,
            accountId: posting.category_id,
            name: posting.category_name ?? "",
            kind: "category",
            amount: -posting.amount,
            memo: posting.memo,
          },
        ],
  );
};

export const listRegister = (book: Book, query: RegisterQuery): RegisterPage => {
  const where = [sql`a.type IN ('asset', 'liability')`];

  if (query.account !== undefined) {
    where.push(sql`p.account_id = ${query.account}`);
  }

  if (query.accounts !== undefined) {
    where.push(sql`p.account_id IN (${inList(query.accounts)})`);
  }

  if (query.categories !== undefined) {
    const list = inList(query.categories);
    where.push(
      sql`EXISTS (SELECT 1 FROM postings q WHERE q.transaction_id = t.id AND (q.account_id IN (${list}) OR q.category_id IN (${list})))`,
    );
  }

  if (query.payees !== undefined) {
    where.push(sql`t.payee_id IN (${inList(query.payees)})`);
  }

  if (query.from !== undefined) {
    where.push(sql`t.date >= ${dayToInt(query.from)}`);
  }

  if (query.to !== undefined) {
    where.push(sql`t.date <= ${dayToInt(query.to)}`);
  }

  if (query.status !== undefined) {
    where.push(
      sql`(CASE WHEN p.reconciled = 1 THEN 'reconciled' WHEN p.cleared = 1 THEN 'cleared' ELSE 'uncleared' END) IN (${inList(query.status)})`,
    );
  }

  if (query.onBudget !== undefined) {
    where.push(sql`a.on_budget = ${query.onBudget ? 1 : 0}`);
  }

  if (query.uncategorized === true) {
    where.push(
      sql`a.on_budget = 1 AND t.id IN (SELECT q.transaction_id FROM postings q JOIN accounts c ON c.id = q.account_id WHERE c.system = 'uncategorized')`,
    );
  }

  if (query.ids !== undefined) {
    where.push(sql`t.id IN (${inList(query.ids)})`);
  }

  if (query.query !== undefined && query.query.trim() !== "") {
    const like = `%${query.query.trim().toLowerCase()}%`;
    where.push(
      sql`(lower(coalesce(pe.name, '')) LIKE ${like} OR lower(coalesce(t.notes, '')) LIKE ${like} OR EXISTS (
         SELECT 1 FROM postings q JOIN accounts c ON c.id = q.account_id
         WHERE q.transaction_id = t.id AND (lower(c.name) LIKE ${like} OR lower(coalesce(q.memo, '')) LIKE ${like})))`,
    );
  }

  const filtered = where.length > 2 || query.account === undefined;

  const balance =
    query.account !== undefined && !filtered
      ? sql`sum(p.amount) OVER (ORDER BY t.date, t.created_at, p.id ROWS UNBOUNDED PRECEDING)`
      : sql`NULL`;

  const base = sql`
    FROM postings p
    JOIN transactions t ON t.id = p.transaction_id
    JOIN accounts a ON a.id = p.account_id
    LEFT JOIN payees pe ON pe.id = t.payee_id
    WHERE ${sql.join(where, sql` AND `)}`;

  const total = defined(book.db.get<{ n: number }>(sql`SELECT count(*) AS n ${base}`)).n;

  const limit = query.limit ?? 200;
  const offset = query.offset ?? 0;

  const rows = book.db.all<Row>(
    sql`SELECT * FROM (
        SELECT t.id AS transaction_id, p.id AS posting_id, p.account_id, a.name AS account_name,
          t.date, t.payee_id, pe.name AS payee, t.notes, p.amount, p.cleared, p.reconciled,
          t.schedule_id, ${balance} AS balance, t.created_at
        ${base}
      ) ORDER BY date DESC, created_at DESC, posting_id DESC LIMIT ${limit} OFFSET ${offset}`,
  );

  const transactionIds = [...new Set(rows.map((row) => row.transaction_id))];

  const others = Map.groupBy(
    transactionIds.length === 0
      ? []
      : book.db.all<OtherPosting>(
          sql`SELECT q.transaction_id, q.id, q.account_id, c.name, c.type, c.system, q.amount, q.memo,
               q.category_id, cc.name AS category_name
             FROM postings q JOIN accounts c ON c.id = q.account_id
             LEFT JOIN accounts cc ON cc.id = q.category_id
             WHERE q.transaction_id IN (${inList(transactionIds)})
             ORDER BY q.sort_order`,
        ),
    (posting) => posting.transaction_id,
  );

  return {
    total,
    rows: rows.map((row): RegisterRow => {
      const rest = (others.get(row.transaction_id) ?? []).filter(
        (posting) => posting.id !== row.posting_id,
      );

      return {
        transactionId: row.transaction_id,
        postingId: row.posting_id,
        accountId: row.account_id,
        accountName: row.account_name,
        date: intToDay(row.date),
        payeeId: row.payee_id,
        payee: row.payee,
        notes: row.notes,
        amount: row.amount,
        cleared: row.cleared === 1,
        reconciled: row.reconciled === 1,
        scheduleId: row.schedule_id,
        counterpart: counterpartOf(rest),
        splits: splitsOf(rest),
        balance: row.balance,
      };
    }),
  };
};
