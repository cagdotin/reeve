// @effect-diagnostics nodeBuiltinImport:off -- Export copies the book's files synchronously beside a node:sqlite transaction.
import { stringify as csvStringify } from "csv-stringify/sync";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-sqlite";
import { Schema } from "effect";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { invalid, readSettings, writeSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { openDatabase } from "../db/open.ts";
import { rowReader } from "../db/rows.ts";
import { homeOfBook, receiptsDir } from "../home.ts";
import { restoreLegacyPhotos } from "../receipts/compatibility.ts";
import * as t from "../db/schema.ts";
import { listRegister } from "../ledger/register.ts";
import type { RegisterQuery } from "../ledger/register.ts";

const FORMULA_TRIGGERS = /^[=+\-@\t\r]/u;

interface TransactionCsvRow {
  readonly Account: string;
  readonly Date: string;
  readonly Payee: string;
  readonly Notes: string;
  readonly Category_Group: string;
  readonly Category: string;
  readonly Amount: number;
  readonly Split_Amount: number;
  readonly Cleared: string;
}

const toCsv = (rows: TransactionCsvRow[]) =>
  csvStringify(rows, {
    header: true,
    cast: { string: (value: string) => (FORMULA_TRIGGERS.test(value) ? `'${value}` : value) },
  });

export const integerToAmount = (amount: number): number => amount / 100;

type RegisterRow = ReturnType<typeof listRegister>["rows"][number];

const statusOf = (row: RegisterRow) => {
  if (row.reconciled) {
    return "Reconciled";
  }

  return row.cleared ? "Cleared" : "Not cleared";
};

const categoryOf = (row: RegisterRow) => {
  if (row.counterpart.kind === "category") {
    return { id: row.counterpart.id, name: row.counterpart.name };
  }

  const [line, ...others] = row.splits;

  return line?.kind === "category" && others.length === 0
    ? { id: line.accountId, name: line.name }
    : null;
};

export const exportTransactionsCsv = (book: Book, query: Omit<RegisterQuery, "limit">): string => {
  const groups = new Map(
    book.db
      .select({ id: t.accounts.id, group: t.categoryGroups.name })
      .from(t.accounts)
      .innerJoin(t.categoryGroups, eq(t.categoryGroups.id, t.accounts.groupId))
      .all()
      .map((row) => [row.id, row.group]),
  );

  const { rows } = listRegister(book, { ...query, limit: Number.MAX_SAFE_INTEGER });

  return toCsv(
    rows.flatMap((row) => {
      const category = categoryOf(row);

      if (row.counterpart.kind !== "split") {
        return [
          {
            Account: row.accountName,
            Date: row.date,
            Payee: row.payee ?? "",
            Notes: row.notes ?? "",
            Category_Group: category === null ? "" : (groups.get(category.id) ?? ""),
            Category: category?.name ?? "",
            Amount: integerToAmount(row.amount),
            Split_Amount: 0,
            Cleared: statusOf(row),
          },
        ];
      }

      const count = row.splits.length;

      return [
        {
          Account: row.accountName,
          Date: row.date,
          Payee: row.payee ?? "",
          Notes: `(SPLIT INTO ${count}) ${row.notes ?? ""}`,
          Category_Group: "",
          Category: "",
          Amount: 0,
          Split_Amount: integerToAmount(row.amount),
          Cleared: statusOf(row),
        },
        ...row.splits.map((line, index) => ({
          Account: row.accountName,
          Date: row.date,
          Payee: row.payee ?? "",
          Notes: `(SPLIT ${index + 1} OF ${count}) ${line.memo ?? ""}`,
          Category_Group: line.kind === "category" ? (groups.get(line.accountId) ?? "") : "",
          Category: line.kind === "category" ? line.name : "",
          Amount: integerToAmount(line.amount),
          Split_Amount: 0,
          Cleared: statusOf(row),
        })),
      ];
    }),
  );
};

export const backupPhotosDir = (path: string) => `${nodePath.resolve(path)}.receipts`;

const copyPhotos = (from: string, to: string) => {
  cpSync(from, to, { recursive: true, filter: (source) => nodePath.basename(source) !== ".trash" });
};

const hasPhotos = (folder: string) =>
  existsSync(folder) && readdirSync(folder).some((name) => name !== ".trash");

export const exportBook = (
  book: Book,
  input: { readonly path: string; readonly overwrite?: boolean },
) => {
  const path = nodePath.resolve(input.path);
  const photos = backupPhotosDir(path);

  if (existsSync(path) || existsSync(photos)) {
    if (input.overwrite !== true) {
      invalid(`${existsSync(path) ? path : photos} already exists`);
    }

    rmSync(path, { force: true });
    rmSync(photos, { recursive: true, force: true });
  }

  if (!existsSync(nodePath.dirname(path))) {
    invalid(`The folder ${nodePath.dirname(path)} does not exist`);
  }

  restoreLegacyPhotos(book);
  book.client.prepare("VACUUM INTO ?").run(path);
  const source = receiptsDir(homeOfBook(book.file), book.id);
  const withPhotos = hasPhotos(source);

  if (withPhotos) {
    copyPhotos(source, photos);
  }

  return { path, bytes: statSync(path).size, photos: withPhotos ? photos : null };
};

export const restorePhotos = (book: Book, backupPath: string) => {
  const photos = backupPhotosDir(backupPath);

  if (hasPhotos(photos)) {
    copyPhotos(photos, receiptsDir(homeOfBook(book.file), book.id));
  }
};

const SKIPPED_TABLES = new Set([
  "__migrations",
  "undo_log",
  "undo_state",
  "bank_connections",
  "bank_links",
]);

export const openBackup = (path: string) => {
  const file = nodePath.resolve(path);

  if (!existsSync(file)) {
    invalid(`${file} does not exist`);
  }

  const folder = mkdtempSync(nodePath.join(tmpdir(), "reeve-restore-"));
  const copy = nodePath.join(folder, "backup.sqlite");
  copyFileSync(file, copy);

  const cleanup = () => {
    rmSync(folder, { recursive: true, force: true });
  };

  try {
    const database = openDatabase(copy);
    const settings = readSettings(drizzle({ client: database.client }));
    database.client.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;");
    database.close();

    return { file: copy, settings, cleanup };
  } catch (error) {
    cleanup();

    return invalid(
      `${file} is not a reeve backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

const quoteId = (name: string) => `"${name.replaceAll('"', '""')}"`;

const Named = rowReader(Schema.Struct({ name: Schema.String }));

export const restoreInto = (book: Book, backupFile: string, name: string | undefined) => {
  const { client } = book;
  client.prepare("ATTACH DATABASE ? AS backup").run(backupFile);

  try {
    const tables = Named.all(
      client.prepare(
        "SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      ),
    ).flatMap(({ name: table }) => (SKIPPED_TABLES.has(table) ? [] : [table]));

    client.exec("BEGIN IMMEDIATE");

    try {
      client.exec("PRAGMA defer_foreign_keys = ON");

      for (const table of tables) {
        const columns = Named.all(client.prepare(`PRAGMA main.table_info(${quoteId(table)})`))
          .map((column) => quoteId(column.name))
          .join(", ");

        client.exec(`DELETE FROM main.${quoteId(table)}`);
        client.exec(
          `INSERT INTO main.${quoteId(table)} (${columns}) SELECT ${columns} FROM backup.${quoteId(table)}`,
        );
      }

      if (name !== undefined) {
        writeSettings(book.db, { name });
      }

      client.exec("COMMIT");
    } catch (error) {
      client.exec("ROLLBACK");
      throw error;
    }
  } finally {
    client.exec("DETACH DATABASE backup");
  }
};
