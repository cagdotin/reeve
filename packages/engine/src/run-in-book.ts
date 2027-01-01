import { BankError, BookNotFound, InvalidRequest, NotFound, StorageError } from "@reeve/contract";
import { Effect, Schema } from "effect";
import type { Book } from "./book.ts";
import type { Books } from "./books.ts";
import { nowMillis } from "./clock.ts";
import { inSlicedTransaction, inTransaction, openWriter } from "./db/open.ts";
import type { Slices } from "./slices.ts";
import { Caller, recordAuthor } from "./step-authors.ts";

export type DomainError = InvalidRequest | NotFound | BookNotFound | BankError | StorageError;

export const failure = (cause: unknown): DomainError =>
  Schema.is(InvalidRequest)(cause) ||
  Schema.is(NotFound)(cause) ||
  Schema.is(BookNotFound)(cause) ||
  Schema.is(BankError)(cause)
    ? cause
    : new StorageError({ message: cause instanceof Error ? cause.message : String(cause), cause });

export const inTurn = <A>(
  books: Books["Service"],
  id: string,
  write: (book: Book) => Effect.Effect<A, DomainError>,
): Effect.Effect<A, DomainError> =>
  books.inTurn(id)(
    Effect.zipWith(books.open(id), Caller, (book, caller) => ({ ...book, caller })).pipe(
      Effect.flatMap(write),
      Effect.tap(() => books.changed(id)),
      Effect.uninterruptible,
    ),
  );

export const runInBook = <A>(
  books: Books["Service"],
  { id }: Pick<Book, "id">,
  readonly: boolean,
  run: (book: Book) => A,
): Effect.Effect<A, DomainError> =>
  readonly
    ? books
        .open(id)
        .pipe(Effect.flatMap((book) => Effect.try({ try: () => run(book), catch: failure })))
    : inTurn(books, id, (book) =>
        Effect.try({
          try: () => inTransaction(book.client, () => run(book), { onStep: recordAuthor(book) }),
          catch: failure,
        }),
      );

export const runQuietly = <A>(
  books: Books["Service"],
  { id }: Pick<Book, "id">,
  run: (book: Book) => A,
): Effect.Effect<A, DomainError> =>
  inTurn(books, id, (book) =>
    Effect.try({
      try: () => inTransaction(book.client, () => run(book), { record: false }),
      catch: failure,
    }),
  );

const SLICE_MS = 20;

const nextSlice = <A>(slices: Slices<A>): IteratorResult<undefined, A> => {
  const end = nowMillis() + SLICE_MS;
  for (;;) {
    const step = slices.next();
    if (step.done === true || nowMillis() >= end) {
      return step;
    }
  }
};

export const runInSlices = <A>(
  books: Books["Service"],
  { id }: Pick<Book, "id">,
  run: (writer: Book) => Slices<A>,
): Effect.Effect<A, DomainError> =>
  inTurn(books, id, (book) =>
    Effect.acquireUseRelease(
      Effect.try({ try: () => openWriter(book.file), catch: failure }),
      ({ db, client }) =>
        Effect.gen(function* runSlices() {
          const slices = inSlicedTransaction(
            client,
            () => run({ ...book, db, client }),
            recordAuthor(book),
          );
          for (;;) {
            const step = yield* Effect.try({ try: () => nextSlice(slices), catch: failure });
            if (step.done === true) {
              return step.value;
            }
            yield* Effect.yieldNow;
          }
        }),
      ({ close }) => Effect.sync(close),
    ),
  );
