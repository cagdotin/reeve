// @effect-diagnostics nodeBuiltinImport:off -- Photos are copied synchronously beside the copy of a book that names them.
import { Schema } from "effect";
import { createHash } from "node:crypto";
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
} from "node:fs";
import nodePath from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newId } from "./book.ts";
import { flushToDisk, refuseWhatIsNoBook } from "./db/copy.ts";
import { rowReader } from "./db/rows.ts";
import { photoTrashDir } from "./home.ts";

const poolIn = (backups: string) => nodePath.join(backups, "receipts");

const PhotoRow = rowReader(
  Schema.Struct({
    id: Schema.String,
    receipt_id: Schema.String,
    file_name: Schema.String,
    sha256: Schema.String,
  }),
);

const Named = rowReader(Schema.Struct({ name: Schema.String }));

export interface NamedPhoto {
  readonly id: string;
  readonly place: string;
  readonly sha256: string;
}

export const photosNamedBy = (client: DatabaseSync): NamedPhoto[] =>
  Named.get(
    client.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'receipt_photos'",
    ),
  ) === undefined
    ? []
    : PhotoRow.all(
        client.prepare("SELECT id, receipt_id, file_name, sha256 FROM receipt_photos"),
      ).map(({ id, receipt_id: receipt, file_name: name, sha256 }) => ({
        id,
        place: nodePath.join(receipt, name),
        sha256,
      }));

const photosNamedByCopy = (file: string): NamedPhoto[] => {
  const client = new DatabaseSync(file, { readOnly: true });
  try {
    refuseWhatIsNoBook(client);
    return photosNamedBy(client);
  } finally {
    client.close();
  }
};

const orElse = <A>(run: () => A, otherwise: A): A => {
  try {
    return run();
  } catch {
    return otherwise;
  }
};

const copiesIn = (backups: string): string[] =>
  readdirSync(backups)
    .filter((name) => name.endsWith(".sqlite"))
    .map((name) => nodePath.join(backups, name));

const isPhotoPlace = (place: string) => {
  const parts = place.split(nodePath.sep);
  return parts.length === 2 && parts.every((part) => part !== "" && !part.startsWith("."));
};

const photosIn = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .flatMap((entry) =>
          entry.isFile()
            ? [nodePath.relative(folder, nodePath.join(entry.parentPath, entry.name))]
            : [],
        )
        .filter(isPhotoPlace)
    : [];

const copyWhole = (source: string, target: string, staging: string) => {
  const partial = nodePath.join(staging, `${newId()}.partial`);
  mkdirSync(staging, { recursive: true });
  try {
    copyFileSync(source, partial, constants.COPYFILE_FICLONE);
    flushToDisk(partial);
    mkdirSync(nodePath.dirname(target), { recursive: true });
    renameSync(partial, target);
  } finally {
    rmSync(partial, { force: true });
  }
};

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

interface PhotosToBring {
  readonly photos: readonly NamedPhoto[];
  readonly from: readonly string[];
  readonly to: string;
  readonly staging: string;
  readonly isRight: (file: string, photo: NamedPhoto) => boolean;
}

const bringPhotos = ({ photos, from, to, staging, isRight }: PhotosToBring) => {
  const held = new Set(photosIn(to));
  const missing: NamedPhoto[] = [];
  const failed: { readonly photo: NamedPhoto; readonly reason: string }[] = [];
  for (const photo of photos.filter(({ place }) => !held.has(place))) {
    try {
      const source = isPhotoPlace(photo.place)
        ? from
            .map((folder) => nodePath.join(folder, photo.place))
            .find((file) => existsSync(file) && isRight(file, photo))
        : undefined;
      if (source === undefined) {
        missing.push(photo);
      } else {
        copyWhole(source, nodePath.join(to, photo.place), staging);
      }
    } catch (error) {
      failed.push({ photo, reason: reasonOf(error) });
    }
  }
  return { missing, failed };
};

export const bringPhotosOfBackup = (
  photos: readonly NamedPhoto[],
  backup: string,
  receipts: string,
): NamedPhoto[] => {
  const { missing, failed } = bringPhotos({
    photos,
    from: [poolIn(nodePath.dirname(backup))],
    to: receipts,
    staging: receipts,
    isRight: (file, { sha256 }) =>
      createHash("sha256").update(readFileSync(file)).digest("hex") === sha256,
  });
  return [...missing, ...failed.map(({ photo }) => photo)];
};

const TRIES_AGAIN =
  "The book itself is backed up, and reeve tries the photos again every hour and each time it opens the book";

interface BackedUpBook {
  readonly client: DatabaseSync;
  readonly backups: string;
  readonly receipts: string;
}

const photosNamedByReadable = (copies: readonly string[]): NamedPhoto[] => {
  const named = copies.flatMap((copy) => orElse(() => photosNamedByCopy(copy), []));
  return [...new Map(named.map((photo) => [photo.place, photo])).values()];
};

export const keepPhotos = ({ client, backups, receipts }: BackedUpBook): string | null => {
  try {
    const { missing: notFound, failed } = bringPhotos({
      photos: photosNamedByReadable(copiesIn(backups)),
      from: [receipts, photoTrashDir(receipts)],
      to: poolIn(backups),
      staging: backups,
      isRight: () => true,
    });
    const inBook = new Set(photosNamedBy(client).map(({ place }) => place));
    const missing = notFound.filter(({ place }) => inBook.has(place));
    const told = [
      ...failed
        .slice(0, 1)
        .map(
          ({ reason }) =>
            `Receipt photos that could not be copied to the backups: ${failed.length} (${reason}). ${TRIES_AGAIN}`,
        ),
      ...missing
        .slice(0, 1)
        .map(
          ({ place }) =>
            `Receipt photos in no backup, because their files are gone: ${missing.length} (${nodePath.join(receipts, place)}). Put the files back, or delete these photos from their receipts`,
        ),
    ];
    return told.length === 0 ? null : told.join(". ");
  } catch (error) {
    return `The receipt photos could not be copied to the backups: ${reasonOf(error)}. ${TRIES_AGAIN}`;
  }
};

const removeFromPool = (pool: string, place: string) => {
  rmSync(nodePath.join(pool, place), { force: true });
  const receipt = nodePath.join(pool, nodePath.dirname(place));
  if (existsSync(receipt) && readdirSync(receipt).length === 0) {
    rmdirSync(receipt);
  }
};

const unnamedIn = (pool: string, backups: string): string[] => {
  const held = photosIn(pool);
  if (held.length === 0) {
    return [];
  }
  const named = new Set(
    copiesIn(backups).flatMap((copy) => photosNamedByCopy(copy).map(({ place }) => place)),
  );
  return held.filter((place) => !named.has(place));
};

export const removeUnnamedPhotos = (backups: string) => {
  const pool = poolIn(backups);
  for (const place of orElse(() => unnamedIn(pool, backups), [])) {
    orElse(() => {
      removeFromPool(pool, place);
      return true;
    }, false);
  }
};
