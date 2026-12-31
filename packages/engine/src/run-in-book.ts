import { BankError, BookNotFound, InvalidRequest, NotFound, StorageError } from "@reeve/contract";
import { Effect, Schema } from "effect";
import type { Book } from "./book.ts";
import type { Books } from "./books.ts";
import { nowMillis } from "./clock.ts";
import { inSlicedTransaction, inTransaction, openWriter } from "./db/open.ts";
import type { Slices } from "./slices.ts";

export type DomainError = InvalidRequest | NotFound | BookNotFound | BankError | StorageError;

export const failure = (cause: unknown): DomainError =>
  Schema.is(InvalidRequest)(cause) ||
  Schema.is(NotFound)(cause) ||
  Schema.is(BookNotFound)(cause) ||
  Schema.is(BankError)(cause)
    ? cause
    : new StorageError({ message: cause instanceof Error ? cause.message : String(cause), cause });

const inTurn = <A, E>(books: Books["Service"], book: Book, write: Effect.Effect<A, E>) =>
  books
    .inTurn(book.id)(write)
    .pipe(Effect.tap(() => books.changed(book.id)));

export const runInBook = <A>(
  books: Books["Service"],
  book: Book,
  readonly: boolean,
  run: () => A,
): Effect.Effect<A, DomainError> =>
  readonly
    ? Effect.try({ try: run, catch: failure })
    : inTurn(
        books,
        book,
        Effect.try({ try: () => inTransaction(book.client, run), catch: failure }),
      );

export const runQuietly = <A>(
  books: Books["Service"],
  book: Book,
  run: () => A,
): Effect.Effect<A, DomainError> =>
  inTurn(
    books,
    book,
    Effect.try({
      try: () => inTransaction(book.client, run, { record: false }),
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
  book: Book,
  run: (writer: Book) => Slices<A>,
): Effect.Effect<A, DomainError> =>
  inTurn(
    books,
    book,
    Effect.acquireUseRelease(
      Effect.try({ try: () => openWriter(book.file), catch: failure }),
      ({ db, client }) =>
        Effect.gen(function* runSlices() {
          const slices = inSlicedTransaction(client, () => run({ ...book, db, client }));
          for (;;) {
            const step = yield* Effect.try({ try: () => nextSlice(slices), catch: failure });
            if (step.done === true) {
              return step.value;
            }
            yield* Effect.yieldNow;
          }
        }),
      ({ close }) => Effect.sync(close),
    ).pipe(Effect.uninterruptible),
  );
