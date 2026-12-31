// @effect-diagnostics nodeBuiltinImport:off -- A book's file and its journal are looked at and moved synchronously beside node:sqlite.
import { Option, Predicate, Schema } from "effect";
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { newId } from "./book.ts";
import { isoOfMillis, nowMillis } from "./clock.ts";
import { openDatabase } from "./db/open.ts";
import { writeFileAtomic } from "./home.ts";

const statOf = (file: string) => statSync(file, { bigint: true, throwIfNoEntry: false });

export const fileIdentity = (file: string): string | null => {
  const found = statOf(file);
  return found === undefined ? null : `${found.dev}:${found.ino}`;
};

const walIdentity = (file: string): string | null => {
  const found = statOf(`${file}-wal`);
  return found === undefined ? null : `${found.dev}:${found.ino}:${found.birthtimeNs}`;
};

const Opened = Schema.fromJsonString(Schema.Struct({ file: Schema.String, wal: Schema.String }));

const decodeOpened = Schema.decodeUnknownOption(Opened);

const encodeOpened = Schema.encodeSync(Opened);

const openedFile = (file: string) => `${file}-opened`;

const readOpened = (file: string) =>
  existsSync(openedFile(file))
    ? Option.getOrNull(decodeOpened(readFileSync(openedFile(file), "utf-8")))
    : null;

export const rememberWal = (file: string, identity: string) => {
  const wal = walIdentity(file);
  const known = readOpened(file);
  if (wal !== null && (known?.wal !== wal || known.file !== identity)) {
    writeFileAtomic(openedFile(file), encodeOpened({ file: identity, wal }));
  }
};

const setAside = (file: string, wal: string): string | null => {
  const suffix = `replaced-${isoOfMillis(nowMillis()).replaceAll(":", "-")}`;
  if (existsSync(`${file}-shm`)) {
    renameSync(`${file}-shm`, `${file}-shm.${suffix}`);
  }
  if (walIdentity(file) !== wal) {
    return null;
  }
  const aside = `${file}-wal.${suffix}`;
  renameSync(`${file}-wal`, aside);
  return aside;
};

export const setAsideWalOfReplacedBook = (file: string): string | null => {
  const wal = walIdentity(file);
  const known = readOpened(file);
  return wal !== null && known?.wal === wal && known.file !== fileIdentity(file)
    ? setAside(file, wal)
    : null;
};

const putInPlace = (staged: string, file: string) => {
  try {
    linkSync(staged, file);
  } catch (error) {
    if (!Predicate.hasProperty(error, "code") || error.code !== "EEXIST") {
      copyFileSync(staged, file, constants.COPYFILE_EXCL);
    }
  }
};

export const createBookFile = (file: string): string | null => {
  const staged = `${file}.${newId()}.new`;
  try {
    openDatabase(staged).close();
    const wal = walIdentity(file);
    const aside = wal !== null && !existsSync(file) ? setAside(file, wal) : null;
    putInPlace(staged, file);
    return aside;
  } finally {
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${staged}${suffix}`, { force: true });
    }
  }
};

export const refuseEmptiedFile = (file: string) => {
  if (statOf(file)?.size === 0n) {
    throw new Error(
      `${file} is damaged: it is empty (0 bytes). check_book lists its automatic backups, and restore_book brings one back as a new book`,
    );
  }
};
