// @effect-diagnostics nodeBuiltinImport:off -- Copies of a book are written, listed and removed synchronously beside node:sqlite.
import type { BookBackup } from "@reeve/contract";
import { format } from "date-fns";
import { DateTime, Schema } from "effect";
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
import { keepPhotos, removeUnnamedPhotos } from "./backup-photos.ts";
import { newId } from "./book.ts";
import { isoOfMillis, nowMillis } from "./clock.ts";
import { writeCheckedCopy } from "./db/copy.ts";
import { rowReader } from "./db/rows.ts";
import { backupsDir, receiptsDir } from "./home.ts";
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

const localDay = (at: number | string) =>
  format(DateTime.toDate(DateTime.makeUnsafe(at)), "yyyy-MM-dd");

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const MEASURES = [
  {
    name: "transactions",
    count: `SELECT count(*) AS count FROM (
      SELECT t.id FROM transactions t JOIN postings p ON p.transaction_id = t.id
      GROUP BY t.id HAVING count(p.id) >= 2 AND sum(p.amount) = 0)`,
  },
  {
    name: "accounts",
    count: "SELECT count(*) AS count FROM accounts WHERE type IN ('asset', 'liability')",
  },
];

const sizesOf = (client: DatabaseSync): readonly number[] =>
  MEASURES.map(({ count }) => Count.one(client.prepare(count)).count);

const sizesOfFile = (file: string): readonly number[] => {
  try {
    const client = new DatabaseSync(file, { readOnly: true });
    try {
      return sizesOf(client);
    } finally {
      client.close();
    }
  } catch {
    return [];
  }
};

const fullerCopies = (client: DatabaseSync, folder: string) => {
  const now = sizesOf(client);
  const copies = listBackups(folder).map((backup) => ({ backup, sizes: sizesOfFile(backup.path) }));
  return MEASURES.flatMap(({ name }, index) => {
    const has = now[index] ?? 0;
    const most = Math.max(0, ...copies.map(({ sizes }) => sizes[index] ?? 0));
    const fullest = copies.find(({ sizes }) => sizes[index] === most)?.backup;
    return fullest === undefined || most <= has ? [] : [{ name, has, had: most, backup: fullest }];
  });
};

const rotate = (client: DatabaseSync, folder: string, kind: BackupKind) => {
  const backups = takenUntilNow(folder, kind);
  const days = backups.map(({ takenAt }) => localDay(takenAt));
  const candidates =
    kind === "daily" ? backups.filter((_, index) => days[index] !== days[index - 1]) : backups;
  const kept = new Set(
    [
      ...candidates.slice(0, KEPT[kind]),
      ...fullerCopies(client, folder).map(({ backup }) => backup),
    ].map(({ path }) => path),
  );
  for (const { path } of backups) {
    if (!kept.has(path)) {
      rmSync(path, { force: true });
    }
  }
};

const damageOf = (client: DatabaseSync): string | null => {
  try {
    const [first, ...others] = problemsOf(client);
    return first === undefined
      ? null
      : `The book is damaged: ${first}${others.length === 0 ? "" : ` (and ${others.length} more)`}. No older backup is deleted while this lasts. check_book lists them, and restore_book brings one back as a new book`;
  } catch (error) {
    return `The book cannot be checked: ${error instanceof Error ? error.message : String(error)}. No older backup is deleted while this lasts`;
  }
};

const shrinkageOf = (client: DatabaseSync, folder: string): string | null => {
  const lost = fullerCopies(client, folder)
    .filter(({ has, had }) => has * 2 < had)
    .map(
      ({ name, has, had, backup }) =>
        `${name}: ${has}, and ${had} in the backup of ${localDay(backup.takenAt)}`,
    );
  return lost.length === 0
    ? null
    : `The book holds far less than it did (${lost.join("; ")}). If you removed them yourself, there is nothing to do. If not, restore_book brings that backup back as a new book; reeve keeps it until the book has grown again`;
};

const warningFile = (folder: string) => nodePath.join(folder, "warning.txt");

const noteWarning = (folder: string, warning: string | null): string | null => {
  if (warning === null) {
    rmSync(warningFile(folder), { force: true });
  } else {
    writeFileSync(warningFile(folder), `${warning}\n`);
  }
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

const UNFINISHED =
  "The latest backup was interrupted before its receipt photos were copied. Opening the book copies them";

const warningOf = (...problems: readonly (string | null)[]): string | null => {
  const told = problems.filter((problem) => problem !== null);
  return told.length === 0 ? null : told.join(". ");
};

const backUp = (client: DatabaseSync, home: string, id: string, kind: BackupKind) => {
  const folder = backupsDir(home, id);
  mkdirSync(folder, { recursive: true });
  removeInterrupted(folder);
  const copy = nodePath.join(folder, `${newId()}.partial`);
  try {
    writeCheckedCopy(client, copy);
    keepUnlessUnchanged(copy, folder, kind);
    noteWarning(folder, UNFINISHED);
    const photos = keepPhotos({ client, backups: folder, receipts: receiptsDir(home, id) });
    const damage = damageOf(client);
    if (damage === null) {
      rotate(client, folder, kind);
      removeUnnamedPhotos(folder);
    }
    return noteWarning(folder, warningOf(damage ?? shrinkageOf(client, folder), photos));
  } finally {
    rmSync(copy, { force: true });
  }
};

export const backUpDaily = (client: DatabaseSync, home: string, id: string): string | null => {
  const folder = backupsDir(home, id);
  const [newest] = takenUntilNow(folder, "daily");
  if (newest === undefined || localDay(statSync(newest.path).mtimeMs) !== localDay(nowMillis())) {
    return backUp(client, home, id, "daily");
  }
  return existsSync(warningFile(folder))
    ? noteWarning(
        folder,
        warningOf(
          damageOf(client) ?? shrinkageOf(client, folder),
          keepPhotos({ client, backups: folder, receipts: receiptsDir(home, id) }),
        ),
      )
    : null;
};

export const backUpBeforeUpdate = (file: string, home: string, id: string) => {
  const reader = new DatabaseSync(file, { readOnly: true });
  try {
    backUp(reader, home, id, "before-update");
  } catch (error) {
    throw new Error(
      `reeve has to update this book and could not copy it to ${backupsDir(home, id)} first (${error instanceof Error ? error.message : String(error)}). Nothing in the book was changed. Make room for a copy there, then open it again`,
      { cause: error },
    );
  } finally {
    reader.close();
  }
};
