// @effect-diagnostics nodeBuiltinImport:off -- Copies of a book are written, listed and removed synchronously beside node:sqlite.
import type { BookBackup } from "@reeve/contract";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import nodePath from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newId } from "./book.ts";
import { isoOfMillis, nowMillis } from "./clock.ts";
import { writeCheckedCopy } from "./db/copy.ts";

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

const ofKind = (folder: string, kind: BackupKind) =>
  listBackups(folder).filter((backup) => backup.kind === kind);

const checkedNow = (path: string) => {
  const seconds = nowMillis() / 1000;
  utimesSync(path, seconds, seconds);
};

const isSameFile = (a: string, b: string) => readFileSync(a).equals(readFileSync(b));

const keepUnlessUnchanged = (copy: string, folder: string, kind: BackupKind) => {
  const [newest] = ofKind(folder, kind);
  if (newest !== undefined && isSameFile(copy, newest.path)) {
    checkedNow(newest.path);
    return;
  }
  const path = nodePath.join(folder, fileName(nowMillis(), kind));
  renameSync(copy, path);
  checkedNow(path);
  for (const old of ofKind(folder, kind).slice(KEPT[kind])) {
    rmSync(old.path, { force: true });
  }
};

const backUp = (client: DatabaseSync, folder: string, kind: BackupKind) => {
  mkdirSync(folder, { recursive: true });
  const copy = nodePath.join(folder, `${newId()}.partial`);
  try {
    writeCheckedCopy(client, copy);
    keepUnlessUnchanged(copy, folder, kind);
  } finally {
    rmSync(copy, { force: true });
  }
};

const isDue = (folder: string) => {
  const [newest] = ofKind(folder, "daily");
  return newest === undefined || Math.abs(nowMillis() - statSync(newest.path).mtimeMs) >= DAY_MS;
};

export const backUpDaily = (client: DatabaseSync, folder: string) => {
  if (isDue(folder)) {
    backUp(client, folder, "daily");
  }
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
