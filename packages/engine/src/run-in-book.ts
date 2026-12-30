import { BankError, BookNotFound, InvalidRequest, NotFound, StorageError } from "@reeve/contract";
import { Effect, Schema } from "effect";
import type { Book } from "./book.ts";
import type { Books } from "./books.ts";
import { inTransaction } from "./db/open.ts";

export type DomainError = InvalidRequest | NotFound | BookNotFound | BankError | StorageError;

export const failure = (cause: unknown): DomainError =>
  Schema.is(InvalidRequest)(cause) ||
  Schema.is(NotFound)(cause) ||
  Schema.is(BookNotFound)(cause) ||
  Schema.is(BankError)(cause)
    ? cause
    : new StorageError({ message: cause instanceof Error ? cause.message : String(cause), cause });

export const runInBook = <A>(
  books: Books["Service"],
  book: Book,
  readonly: boolean,
  run: () => A,
): Effect.Effect<A, DomainError> =>
  Effect.try({
    try: () => (readonly ? run() : inTransaction(book.client, run)),
    catch: failure,
  }).pipe(Effect.tap(() => (readonly ? Effect.void : books.changed(book.id))));

export const runQuietly = <A>(
  books: Books["Service"],
  book: Book,
  run: () => A,
): Effect.Effect<A, DomainError> =>
  Effect.try({
    try: () => inTransaction(book.client, run, { record: false }),
    catch: failure,
  }).pipe(Effect.tap(() => books.changed(book.id)));
