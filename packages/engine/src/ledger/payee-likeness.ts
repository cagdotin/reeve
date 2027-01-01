import type { Payee } from "@reeve/contract";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { accountsInScope, hasScope } from "./account-scope.ts";
import type { AccountScope } from "./account-scope.ts";
import { getPayee, listPayees } from "./payees.ts";
import { defined } from "../defined.ts";

const wordsOf = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^\p{L}\s]+/gu, " ")
    .split(/\s+/u)
    .filter((word) => word !== "");

const canLead = (words: readonly string[]) => words.some((word) => word.length >= 3);

const pairKey = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);

const payeesOn = (book: Book, accounts: readonly string[]): ReadonlySet<string> =>
  new Set(
    book.db
      .selectDistinct({ payee: t.transactions.payeeId })
      .from(t.transactions)
      .innerJoin(t.postings, eq(t.postings.transactionId, t.transactions.id))
      .where(and(isNotNull(t.transactions.payeeId), inArray(t.postings.accountId, accounts)))
      .all()
      .map((row) => defined(row.payee)),
  );

export const suggestPayeeMerges = (book: Book, scope: AccountScope): Payee[][] => {
  const scoped = hasScope(scope) ? payeesOn(book, accountsInScope(book, scope)) : null;
  const apart = new Set(
    book.db
      .select()
      .from(t.payeesApart)
      .all()
      .map((pair) => pairKey(pair.payeeId, pair.otherId)),
  );

  const payees = listPayees(book)
    .map((payee) => ({ payee, words: wordsOf(payee.name) }))
    .filter(({ words }) => words.length > 0)
    .toSorted(
      (a, b) =>
        a.words.length - b.words.length || b.payee.transactionCount - a.payee.transactionCount,
    );
  const roots = new Map<string, string[]>();
  const groups = new Map<string, Payee[]>();
  for (const { payee, words } of payees) {
    const root = words
      .map((_, end) => words.slice(0, end + 1).join(" "))
      .flatMap((prefix) => roots.get(prefix) ?? [])
      .find((id) => !apart.has(pairKey(id, payee.id)));

    if (root === undefined) {
      groups.set(payee.id, [payee]);
      if (canLead(words)) {
        const key = words.join(" ");
        roots.set(key, [...(roots.get(key) ?? []), payee.id]);
      }
    } else {
      defined(groups.get(root)).push(payee);
    }
  }

  return [...groups.values()]
    .flatMap((group) =>
      group.length > 1 && (scoped === null || group.some((payee) => scoped.has(payee.id)))
        ? [
            group.toSorted(
              (a, b) => b.transactionCount - a.transactionCount || a.name.localeCompare(b.name),
            ),
          ]
        : [],
    )
    .toSorted(
      (a, b) =>
        b.reduce((sum, payee) => sum + payee.transactionCount, 0) -
        a.reduce((sum, payee) => sum + payee.transactionCount, 0),
    );
};

export const areKeptApart = (db: Db, a: string, b: string): boolean =>
  db
    .select()
    .from(t.payeesApart)
    .where(and(inArray(t.payeesApart.payeeId, [a, b]), inArray(t.payeesApart.otherId, [a, b])))
    .get() !== undefined;

export const keepPayeesApart = (book: Book, ids: readonly string[]): number => {
  const unique = [...new Set(ids)].toSorted();
  if (unique.length < 2) {
    invalid("Keeping payees apart takes two or more");
  }
  for (const id of unique) {
    getPayee(book.db, id);
  }
  const pairs = unique.flatMap((payeeId, index) =>
    unique.slice(index + 1).map((otherId) => ({ payeeId, otherId })),
  );
  book.db.insert(t.payeesApart).values(pairs).onConflictDoNothing().run();
  return pairs.length;
};
