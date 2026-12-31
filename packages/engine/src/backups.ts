// @effect-diagnostics nodeBuiltinImport:off -- Copies of a book are written, listed and removed synchronously beside node:sqlite.
import type { BookBackup } from "@reeve/contract";
import { Schema } from "effect";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import nodePath from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newId } from "./book.ts";
import { isoOfMillis, nowMillis } from "./clock.ts";
import { writeCheckedCopy } from "./db/copy.ts";
import { rowReader } from "./db/rows.ts";
import { problemsOf } from "./integrity.ts";

type BackupKind = BookBackup["kind"];

const KEPT: Readonly<Record<BackupKind, number>> = { daily: 7, "before-update": 5 };

const DAY_MS = 24 * 60 * 60 * 1000;

const NAME =
  /^(?<day>\d{4}-\d{2}-\d{2})T(?<hour>\d{2})-(?<minute>\d{2})-(?<rest>\d{2}\.\d{3}Z)-(?<kind>daily|before-update)\.sqlite$/u;

const fileName = (at: number, kind: BackupKind) =>
  `${isoOfMillis(at).replaceAll(":", "-")}-${kind}.sqlite`;

const readBackup = (folder: string, name: string): BookBackup[] => {
  const groups = NAME.exec(name)?.groups;
  if (groups === undefined) {
    return [];
  }
  const { day, hour, minute, rest, kind } = groups;
  const path = nodePath.join(folder, name);
  return [
    {
      path,
      takenAt: `${day}T${hour}:${minute}:${rest}`,
      kind: kind === "daily" ? "daily" : "before-update",
      bytes: statSync(path).size,
    },
  ];
};

export const listBackups = (folder: string): BookBackup[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .flatMap((name) => readBackup(folder, name))
        .toSorted((a, b) => b.takenAt.localeCompare(a.takenAt))
    : [];

const takenUntilNow = (folder: string, kind: BackupKind) => {
  const now = isoOfMillis(nowMillis());
  return listBackups(folder).filter((backup) => backup.kind === kind && backup.takenAt <= now);
};

const checkedNow = (path: string) => {
  const seconds = nowMillis() / 1000;
  utimesSync(path, seconds, seconds);
};

const isSameFile = (a: string, b: string) => readFileSync(a).equals(readFileSync(b));

const keepUnlessUnchanged = (copy: string, folder: string, kind: BackupKind) => {
  const [newest] = takenUntilNow(folder, kind);
  if (newest !== undefined && isSameFile(copy, newest.path)) {
    checkedNow(newest.path);
    return;
  }
  const path = nodePath.join(folder, fileName(nowMillis(), kind));
  renameSync(copy, path);
  checkedNow(path);
};

const dayOf = (backup: BookBackup | undefined) => backup?.takenAt.slice(0, 10);

const rotate = (folder: string, kind: BackupKind) => {
  const backups = takenUntilNow(folder, kind);
  const candidates =
    kind === "daily"
      ? backups.filter((backup, index) => dayOf(backup) !== dayOf(backups[index - 1]))
      : backups;
  const kept = new Set(candidates.slice(0, KEPT[kind]));
  for (const old of backups) {
    if (!kept.has(old)) {
      rmSync(old.path, { force: true });
    }
  }
};

const Found = rowReader(Schema.Struct({ found: Schema.Finite }));

const CONTENT = [
  { name: "transactions", rows: "SELECT 1 FROM transactions" },
  { name: "accounts", rows: "SELECT 1 FROM accounts WHERE type IN ('asset', 'liability')" },
];

const contentOf = (client: DatabaseSync) =>
  new Set(
    CONTENT.flatMap(({ name, rows }) =>
      Found.one(client.prepare(`SELECT EXISTS (${rows}) AS found`)).found === 1 ? [name] : [],
    ),
  );

const contentOfFile = (file: string): ReadonlySet<string> => {
  try {
    const client = new DatabaseSync(file, { readOnly: true });
    try {
      return contentOf(client);
    } finally {
      client.close();
    }
  } catch {
    return new Set();
  }
};

const whatIsGone = (client: DatabaseSync, folder: string): string | null => {
  const present = contentOf(client);
  const absent = CONTENT.flatMap(({ name }) => (present.has(name) ? [] : [name]));
  if (absent.length === 0) {
    return null;
  }
  for (const { path, takenAt } of listBackups(folder)) {
    const before = contentOfFile(path);
    const gone = absent.filter((name) => before.has(name));
    if (gone.length > 0) {
      return `The book has no ${gone.join(" and no ")}, and its backup of ${takenAt} has some`;
    }
  }
  return null;
};

const whatIsWrong = (client: DatabaseSync, folder: string): string | null => {
  try {
    const [first, ...others] = problemsOf(client);
    if (first === undefined) {
      return whatIsGone(client, folder);
    }
    return `The book is damaged: ${first}${others.length === 0 ? "" : ` (and ${others.length} more)`}`;
  } catch (error) {
    return `The book cannot be checked: ${error instanceof Error ? error.message : String(error)}`;
  }
};

const warningFile = (folder: string) => nodePath.join(folder, "warning.txt");

const warnOf = (client: DatabaseSync, folder: string): string | null => {
  const wrong = whatIsWrong(client, folder);
  if (wrong === null) {
    rmSync(warningFile(folder), { force: true });
    return null;
  }
  const warning = `${wrong}. No older backup is deleted while this lasts. check_book lists them, and restore_book brings one back as a new book`;
  writeFileSync(warningFile(folder), `${warning}\n`);
  return warning;
};

const INTERRUPTED = /^[0-9a-f-]{36}\.partial(?:-journal)?$/u;

const removeInterrupted = (folder: string) => {
  for (const name of readdirSync(folder)) {
    const path = nodePath.join(folder, name);
    const found = INTERRUPTED.test(name) ? statSync(path, { throwIfNoEntry: false }) : undefined;
    if (found !== undefined && nowMillis() - found.mtimeMs > DAY_MS) {
      rmSync(path, { force: true });
    }
  }
};

const backUp = (client: DatabaseSync, folder: string, kind: BackupKind): string | null => {
  mkdirSync(folder, { recursive: true });
  removeInterrupted(folder);
  const copy = nodePath.join(folder, `${newId()}.partial`);
  try {
    writeCheckedCopy(client, copy);
    const warning = warnOf(client, folder);
    keepUnlessUnchanged(copy, folder, kind);
    if (warning === null) {
      rotate(folder, kind);
    }
    return warning;
  } finally {
    rmSync(copy, { force: true });
  }
};

const isDue = (folder: string) => {
  const [newest] = takenUntilNow(folder, "daily");
  return newest === undefined || Math.abs(nowMillis() - statSync(newest.path).mtimeMs) >= DAY_MS;
};

export const backUpDaily = (client: DatabaseSync, folder: string): string | null => {
  if (isDue(folder)) {
    return backUp(client, folder, "daily");
  }
  return existsSync(warningFile(folder)) ? warnOf(client, folder) : null;
};

export const backUpBeforeUpdate = (file: string, folder: string) => {
  const reader = new DatabaseSync(file, { readOnly: true });
  try {
    backUp(reader, folder, "before-update");
  } catch (error) {
    throw new Error(
      `reeve has to update this book and could not copy it to ${folder} first (${error instanceof Error ? error.message : String(error)}). Nothing in the book was changed. Make room for a copy there, then open it again`,
      { cause: error },
    );
  } finally {
    reader.close();
  }
};
