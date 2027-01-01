import { InvalidRequest, StorageError } from "@reeve/contract";
import type { imports } from "@reeve/contract/catalog";
import { Effect, Schema } from "effect";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import type { BookInput, DomainHandlers, OperationInput } from "../handler.ts";
import {
  exportBook,
  exportTransactionsCsv,
  openBackup,
  restoreInto,
  restorePhotos,
} from "./export.ts";
import { hasFile, prepareFile } from "./prepare.ts";
import { ruleHandlers } from "../rules/handlers.ts";
import { listSchedules } from "../schedules/schedules.ts";
import { importInSlices, importRows } from "./reconcile.ts";
import { besideTheBanks, warningOfBanks } from "../bank/doubts.ts";
import { atOnce } from "../slices.ts";
import type { RowToImport } from "./reconcile.ts";

const storage = (message: string) => (cause: unknown) =>
  Schema.is(InvalidRequest)(cause) ? cause : new StorageError({ message, cause });

const unreadableIds = (
  stored: readonly { readonly id: string; readonly unreadable?: unknown }[],
): string[] => stored.flatMap((each) => (each.unreadable === undefined ? [] : [each.id]));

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
  const { dateFormatChoices, errors, rows } = prepareFile(book, input);
  if (dateFormatChoices.length > 0) {
    invalid(
      `The dates in this file fit more than one order: give dateFormat, one of ${dateFormatChoices.join(", ")}`,
    );
  }
  const [error] = errors;
  if (error !== undefined) {
    const others = errors.length === 1 ? "" : ` (and ${errors.length - 1} more)`;
    invalid(
      `Row ${error.index + 1}: ${error.message}${others}. Nothing was imported: fix the file, or import the rows preview_import can read`,
    );
  }
  return rows;
};

export const importTransactions = function* importTransactions(
  book: Book,
  input: BookInput<"import_transactions">,
) {
  const rows = rowsToImport(book, input);
  const result = yield* importInSlices(book, input.account, rows, {
    reconcile: input.reconcile ?? true,
    dryRun: input.dryRun ?? false,
    titleCase: input.titleCasePayees ?? true,
  });
  const doubles = besideTheBanks(book, input.account, rows, result.rows);
  return { ...result, warning: warningOfBanks(doubles) };
};

export const importHandlers = {
  preview_import: (book, input) => {
    const prepared = prepareFile(book, input);
    const compared =
      input.account === undefined
        ? []
        : importRows(book, input.account, prepared.rows, {
            reconcile: true,
            dryRun: true,
            titleCase: true,
          }).rows;
    const outcomes = new Map(compared.map((outcome) => [outcome.index, outcome]));
    const doubles = new Set(
      input.account === undefined
        ? []
        : besideTheBanks(book, input.account, prepared.rows, compared).map(({ index }) => index),
    );

    return {
      ...prepared,
      rows: prepared.rows.map((row) => {
        const outcome = outcomes.get(row.index);
        return {
          ...row,
          status: outcome?.status ?? null,
          match: outcome !== undefined && outcome.status !== "new" ? outcome.transactionId : null,
          mayBeHere: doubles.has(row.index),
        };
      }),
    };
  },
  import_transactions: (book, input) => atOnce(importTransactions(book, input)),
  export_transactions: exportTransactionsCsv,
  export_book: exportBook,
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

      const missingPhotos = yield* Effect.try({
        try: () => {
          restoreInto(book, backup.file, input.name);
          return restorePhotos(book, input.path);
        },
        catch: storage("Could not restore the backup"),
      }).pipe(Effect.tapError(() => Effect.ignore(books.remove(book.id))));
      yield* books.changed(book.id);
      return {
        ...books.describe(book),
        missingPhotos,
        unreadable: {
          rules: unreadableIds(ruleHandlers.list_rules(book, {})),
          schedules: unreadableIds(listSchedules(book, {})),
        },
      };
    }).pipe(Effect.ensuring(Effect.sync(backup.cleanup)));
  }),
} satisfies DomainHandlers<typeof imports>;
