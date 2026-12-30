import type { Account, Book, CategoryGroup, Payee } from "@reeve/contract";
import { AsyncResult } from "effect/reactivity";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { ListCategories } from "#categories/queries/ListCategories";
import { ListPayees } from "#payees/queries/ListPayees";
import type { NamedRecords } from "./names.ts";

interface WithBook {
  readonly reads: { readonly book: Book };
}

const ofBook = ({ reads }: WithBook) => ({ params: { book: reads.book.id } });

export const recordQueries = {
  accounts: {
    query: ListAccounts,
    args: ({ reads }: WithBook) => inBook(reads.book, { closed: true }),
  },
  categories: { query: ListCategories, args: ofBook },
  payees: { query: ListPayees, args: ofBook },
};

export interface RecordResults<E> {
  readonly accounts: AsyncResult.AsyncResult<readonly Account[], E>;
  readonly categories: AsyncResult.AsyncResult<readonly CategoryGroup[], E>;
  readonly payees: AsyncResult.AsyncResult<readonly Payee[], E>;
}

export const recordsOf = <E>(results: RecordResults<E>): NamedRecords => ({
  accounts: AsyncResult.getOrElse(results.accounts, () => []),
  groups: AsyncResult.getOrElse(results.categories, () => []),
  payees: AsyncResult.getOrElse(results.payees, () => []),
});
