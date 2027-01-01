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
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { invalid, readSettings, writeSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { flushToDisk, writeCheckedCopy } from "../db/copy.ts";
import { atomically, openDatabase, quoteId } from "../db/open.ts";
import { rowReader } from "../db/rows.ts";
import { homeOfBook, receiptsDir } from "../home.ts";
import { missingReferences } from "../integrity.ts";
import { restoreLegacyPhotos } from "../receipts/compatibility.ts";
import * as t from "../db/schema.ts";
import { listRegister } from "../ledger/register.ts";
import type { BookInput } from "../handler.ts";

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

export const exportTransactionsCsv = (
  book: Book,
  query: BookInput<"export_transactions">,
): string => {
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

const REPLACED_PHOTOS = "replaced-receipts";

const backupPhotosDir = (path: string) => `${nodePath.resolve(path)}.receipts`;

const copyPhotos = (from: string, to: string) => {
  cpSync(from, to, { recursive: true, filter: (source) => nodePath.basename(source) !== ".trash" });
};

const hasPhotos = (folder: string) =>
  existsSync(folder) && readdirSync(folder).some((name) => name !== ".trash");

interface BackupFiles {
  readonly file: string;
  readonly photos: string;
}

const isInside = (folder: string, path: string) => {
  const between = nodePath.relative(folder, path);
  return between !== ".." && !between.startsWith(`..${nodePath.sep}`);
};

const refuseUnsafeTarget = ({ file, photos }: BackupFiles, home: string, overwrite: boolean) => {
  const folder = nodePath.dirname(file);
  if (!existsSync(folder)) {
    invalid(`The folder ${folder} does not exist`);
  }
  const realHome = realpathSync.native(home);
  const places = [nodePath.join(realpathSync.native(folder), nodePath.basename(file))];
  if (existsSync(file)) {
    places.push(realpathSync.native(file));
  }
  if (places.some((place) => isInside(realHome, place))) {
    invalid(
      `${file} is inside ${home}, where reeve keeps its own files. Give a path outside that folder`,
    );
  }
  const taken = [file, photos].find((path) => existsSync(path));
  if (taken !== undefined && !overwrite) {
    invalid(`${taken} already exists`);
  }
  if (existsSync(file) && !statSync(file).isFile()) {
    invalid(`${file} is not a file`);
  }
  for (const journal of [`${file}-wal`, `${file}-journal`]) {
    if (existsSync(journal)) {
      invalid(`${file} is a database in use: ${journal} belongs to it. Give another path`);
    }
  }
};

export const replaceBackup = (staged: BackupFiles, target: BackupFiles, replaced: string) => {
  const hadPhotos = existsSync(target.photos);
  if (hadPhotos) {
    renameSync(target.photos, replaced);
  }
  try {
    if (existsSync(staged.photos)) {
      renameSync(staged.photos, target.photos);
    }
    renameSync(staged.file, target.file);
  } catch (error) {
    rmSync(target.photos, { recursive: true, force: true });
    if (hadPhotos) {
      renameSync(replaced, target.photos);
    }
    throw error;
  }
  rmSync(replaced, { recursive: true, force: true });
};

const interruptedExports = (file: string): string[] => {
  const folder = nodePath.dirname(file);
  const prefix = `${nodePath.basename(file)}.partial-`;
  return readdirSync(folder)
    .filter((name) => name.startsWith(prefix))
    .map((name) => nodePath.join(folder, name))
    .filter((left) => existsSync(nodePath.join(left, REPLACED_PHOTOS)));
};

const setAsideInterruptedExports = (file: string) => {
  for (const left of interruptedExports(file)) {
    renameSync(left, left.replace(`${file}.partial-`, `${file}.interrupted-`));
  }
};

const flushFolder = (folder: string) => {
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      flushToDisk(nodePath.join(entry.parentPath, entry.name));
    }
  }
};

export const exportBook = (book: Book, input: BookInput<"export_book">) => {
  const path = nodePath.resolve(input.path);
  const home = homeOfBook(book.file);
  const target = { file: path, photos: backupPhotosDir(path) };
  refuseUnsafeTarget(target, home, input.overwrite === true);
  restoreLegacyPhotos(book);
  const source = receiptsDir(home, book.id);
  const withPhotos = hasPhotos(source);
  const staging = mkdtempSync(`${path}.partial-`);
  const staged = {
    file: nodePath.join(staging, "book.sqlite"),
    photos: nodePath.join(staging, "receipts"),
  };
  const replaced = nodePath.join(staging, REPLACED_PHOTOS);
  try {
    writeCheckedCopy(book.client, staged.file);
    if (withPhotos) {
      copyPhotos(source, staged.photos);
      flushFolder(staged.photos);
    }
    replaceBackup(staged, target, replaced);
  } finally {
    if (!existsSync(replaced)) {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  setAsideInterruptedExports(path);
  return { path, bytes: statSync(path).size, photos: withPhotos ? target.photos : null };
};

export const restorePhotos = (book: Book, backupPath: string) => {
  const photos = backupPhotosDir(backupPath);
  if (hasPhotos(photos)) {
    copyPhotos(photos, receiptsDir(homeOfBook(book.file), book.id));
  }
};

const refuseInterruptedExport = (file: string) => {
  const [left] = interruptedExports(file);
  if (left !== undefined) {
    invalid(
      `An export to ${file} did not finish, and the receipt photos of the backup it was replacing are in ${nodePath.join(left, REPLACED_PHOTOS)}. If ${backupPhotosDir(file)} is missing, move them there. Then delete ${left} and try again`,
    );
  }
};

const SKIPPED_TABLES = new Set([
  "__migrations",
  "undo_log",
  "undo_state",
  "bank_connections",
  "bank_links",
]);

const ABANDONED_TABLE = "steward_proposals";

const isCopied = (table: string) => !SKIPPED_TABLES.has(table) && table !== ABANDONED_TABLE;

export const openBackup = (path: string) => {
  const file = nodePath.resolve(path);
  if (!existsSync(file)) {
    invalid(`${file} does not exist`);
  }
  refuseInterruptedExport(file);
  const folder = mkdtempSync(nodePath.join(tmpdir(), "reeve-restore-"));
  const copy = nodePath.join(folder, "backup.sqlite");
  copyFileSync(file, copy);
  const cleanup = () => {
    rmSync(folder, { recursive: true, force: true });
  };
  const opened = () => {
    const database = openDatabase(copy);
    const settings = readSettings(drizzle({ client: database.client }));
    const broken = missingReferences(database.client, isCopied);
    database.client.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;");
    database.close();
    return { settings, broken };
  };
  let backup: ReturnType<typeof opened>;
  try {
    backup = opened();
  } catch (error) {
    cleanup();
    return invalid(
      `${file} is not a reeve backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (backup.broken.length > 0) {
    cleanup();
    return invalid(
      `${file} cannot be restored, because it is damaged. ${backup.broken.join(". ")}. Nothing was changed: restore another backup, such as one of the automatic ones check_book lists`,
    );
  }
  return { file: copy, settings: backup.settings, cleanup };
};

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
    atomically(client, () => {
      client.exec("PRAGMA defer_foreign_keys = ON");
      for (const table of tables) {
        const columns = Named.all(client.prepare(`PRAGMA main.table_info(${quoteId(table)})`))
          .map((column) => quoteId(column.name))
          .join(", ");
        // oxlint-disable-next-line ledger/one-postings-path -- A restore copies every table of a backup as it is, and `check_book` names what does not balance.
        client.exec(`DELETE FROM main.${quoteId(table)}`);
        client.exec(
          // oxlint-disable-next-line ledger/one-postings-path -- A restore copies every table of a backup as it is, and `check_book` names what does not balance.
          `INSERT INTO main.${quoteId(table)} (${columns}) SELECT ${columns} FROM backup.${quoteId(table)} ORDER BY rowid`,
        );
      }
      if (name !== undefined) {
        writeSettings(book.db, { name });
      }
    });
  } finally {
    client.exec("DETACH DATABASE backup");
  }
};
