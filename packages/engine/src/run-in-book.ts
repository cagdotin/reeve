import { BankError, BookNotFound, InvalidRequest, NotFound, StorageError } from "@reeve/contract";
import { Effect, Schema } from "effect";
import type { Book } from "./book.ts";
import type { Books } from "./books.ts";
import { inTransaction } from "./db/open.ts";

export type DomainError = InvalidRequest | NotFound | BookNotFound | BankError | StorageError;

export const failure = (error: unknown): DomainError =>
  Schema.is(InvalidRequest)(error) ||
  Schema.is(NotFound)(error) ||
  Schema.is(BookNotFound)(error) ||
  Schema.is(BankError)(error)
    ? error
    : new StorageError({
        message: error instanceof Error ? error.message : String(error),
        cause: error,
      });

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
