import { InvalidRequest, StorageError } from "@reeve/contract";
import type { imports } from "@reeve/contract/catalog";
import { Effect, Schema } from "effect";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import type { DomainHandlers, OperationInput } from "../handler.ts";
import {
  exportBook,
  exportTransactionsCsv,
  openBackup,
  restoreInto,
  restorePhotos,
} from "./export.ts";
import { hasFile, prepareFile } from "./prepare.ts";
import { importRows } from "./reconcile.ts";
import type { RowToImport } from "./reconcile.ts";

const storage = (message: string) => (cause: unknown) =>
  Schema.is(InvalidRequest)(cause) ? cause : new StorageError({ message, cause });

const rowsToImport = (
  book: Book,
  input: Omit<OperationInput<"import_transactions">, "book">,
): readonly RowToImport[] => {
  if (input.rows !== undefined) {
    if (hasFile(input)) {
      invalid("Give rows or a file, not both");
    }

    return input.rows.map((row, index) => ({ ...row, index }));
  }

  const { rows, errors } = prepareFile(book, input);
  const [error] = errors;

  return error === undefined ? rows : invalid(error.message);
};

export const importHandlers = {
  preview_import: (book, input) => {
    const prepared = prepareFile(book, input);

    const outcomes =
      input.account === undefined
        ? undefined
        : new Map(
            importRows(book, input.account, prepared.rows, {
              reconcile: true,
              dryRun: true,
              titleCase: true,
            }).rows.map((outcome) => [outcome.index, outcome]),
          );

    return {
      ...prepared,
      rows: prepared.rows.map((row) => {
        const outcome = outcomes?.get(row.index);

        return {
          ...row,
          status: outcome?.status ?? null,
          match: outcome !== undefined && outcome.status !== "new" ? outcome.transactionId : null,
        };
      }),
    };
  },
  import_transactions: (book, input) =>
    importRows(book, input.account, rowsToImport(book, input), {
      reconcile: input.reconcile ?? true,
      dryRun: input.dryRun ?? false,
      titleCase: input.titleCasePayees ?? true,
    }),
  export_transactions: (book, input) => exportTransactionsCsv(book, input),
  export_book: (book, input) => exportBook(book, input),
  restore_book: Effect.fnUntraced(function* restore_book(books, input) {
    const backup = yield* Effect.try({
      try: () => openBackup(input.path),
      catch: storage("Could not read the backup"),
    });

    return yield* Effect.gen(function* fillNewBook() {
      const created = yield* books.create({
        name: input.name ?? backup.settings.name,
        empty: true,
      });

      const book = yield* Effect.mapError(
        books.open(created.id),
        (error) => new StorageError({ message: `Could not open ${created.id}`, cause: error }),
      );

      yield* Effect.try({
        try: () => {
          restoreInto(book, backup.file, input.name);
          restorePhotos(book, input.path);
        },
        catch: storage("Could not restore the backup"),
      }).pipe(Effect.tapError(() => Effect.ignore(books.remove(book.id))));
      yield* books.changed(book.id);

      return books.describe(book);
    }).pipe(Effect.ensuring(Effect.sync(backup.cleanup)));
  }),
} satisfies DomainHandlers<typeof imports>;
