// @effect-diagnostics nodeBuiltinImport:off -- Photos are stored and digested synchronously beside a node:sqlite transaction; Effect's Crypto digest is effectful.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import nodePath from "node:path";
import { asc, eq, sql } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { homeOfBook, receiptsDir } from "../home.ts";
import * as r from "./schema.ts";
import type { ReceiptPhoto } from "./types.ts";
import { nowMillis } from "../clock.ts";

type PhotoRow = typeof r.receiptPhotos.$inferSelect;

const TRASH = ".trash";

const MAX_BYTES = 50 * 1024 * 1024;

export const INLINE_BYTES = 5 * 1024 * 1024;

const MIME_TYPES: ReadonlyMap<string, string> = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
  [".heic", "image/heic"],
  [".heif", "image/heif"],
  [".tif", "image/tiff"],
  [".tiff", "image/tiff"],
  [".pdf", "application/pdf"],
]);

const EXTENSIONS: ReadonlyMap<string, string> = new Map(
  [...MIME_TYPES].map(([extension, mime]) => [mime, extension]),
);

export const bookPhotosDir = (book: Book) => receiptsDir(homeOfBook(book.file), book.id);

const receiptDir = (book: Book, receiptId: string) => nodePath.join(bookPhotosDir(book), receiptId);

const trashDir = (book: Book, receiptId: string) =>
  nodePath.join(bookPhotosDir(book), TRASH, receiptId);

const photoFile = (book: Book, row: PhotoRow): string => {
  const file = nodePath.join(receiptDir(book, row.receiptId), row.fileName);
  const trashed = nodePath.join(trashDir(book, row.receiptId), row.fileName);

  if (!existsSync(file) && existsSync(trashed)) {
    mkdirSync(receiptDir(book, row.receiptId), { recursive: true });
    renameSync(trashed, file);
  }

  return file;
};

export const restorePhotoFiles = (book: Book): void => {
  if (!existsSync(nodePath.join(bookPhotosDir(book), TRASH))) {
    return;
  }

  for (const row of book.db.select().from(r.receiptPhotos).all()) {
    photoFile(book, row);
  }
};

export const photoView = (book: Book, row: PhotoRow): ReceiptPhoto => {
  const path = photoFile(book, row);

  return {
    id: row.id,
    receiptId: row.receiptId,
    position: row.position,
    fileName: row.fileName,
    mimeType: row.mimeType,
    size: row.size,
    sha256: row.sha256,
    path,
    exists: existsSync(path),
  };
};

export const photoRow = (book: Book, id: string): PhotoRow =>
  book.db.select().from(r.receiptPhotos).where(eq(r.receiptPhotos.id, id)).get() ??
  notFound("receipt photo", id);

export const listPhotos = (book: Book, receiptId: string): ReceiptPhoto[] =>
  book.db
    .select()
    .from(r.receiptPhotos)
    .where(eq(r.receiptPhotos.receiptId, receiptId))
    .orderBy(asc(r.receiptPhotos.position))
    .all()
    .map((row) => photoView(book, row));

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "")
    .slice(0, 40) || "photo";

interface PhotoSource {
  readonly path?: string;
  readonly content?: string;
  readonly fileName?: string;
  readonly mimeType?: string;
}

interface PhotoBytes {
  readonly bytes: Buffer;
  readonly name: string;
}

const photoFromPath = (path: string, fileName: string | undefined): PhotoBytes => {
  if (!existsSync(path) || !statSync(path).isFile()) {
    invalid(`${path} is not a file`);
  }

  if (statSync(path).size > MAX_BYTES) {
    invalid("A photo may be at most 50 MB");
  }

  return { bytes: readFileSync(path), name: fileName ?? nodePath.basename(path) };
};

const readPhoto = (source: PhotoSource): PhotoBytes => {
  if (source.path !== undefined) {
    if (source.content !== undefined) {
      invalid("Give a path or content, not both");
    }

    return photoFromPath(nodePath.resolve(source.path), source.fileName);
  }

  if (source.content === undefined) {
    return invalid("Give a path or base64 content");
  }

  if (source.fileName === undefined && source.mimeType === undefined) {
    invalid("Name the content with fileName or mimeType");
  }

  return { bytes: Buffer.from(source.content, "base64"), name: source.fileName ?? "photo" };
};

export const attachPhoto = (
  book: Book,
  input: PhotoSource & { readonly receipt: string },
): ReceiptPhoto => {
  const { bytes, name } = readPhoto(input);

  if (bytes.length === 0) {
    invalid("The photo is empty");
  }

  if (bytes.length > MAX_BYTES) {
    invalid("A photo may be at most 50 MB");
  }

  const extension = nodePath.extname(name).toLowerCase();
  const mimeType = input.mimeType ?? MIME_TYPES.get(extension);

  if (mimeType === undefined) {
    return invalid(`Unknown kind of file ${name}: give mimeType (an image or a PDF)`);
  }

  if (!mimeType.startsWith("image/") && mimeType !== "application/pdf") {
    invalid("A receipt photo is an image or a PDF");
  }

  const position =
    (book.db
      .select({ max: sql<number | null>`max(${r.receiptPhotos.position})` })
      .from(r.receiptPhotos)
      .where(eq(r.receiptPhotos.receiptId, input.receipt))
      .get()?.max ?? 0) + 1;

  const folder = receiptDir(book, input.receipt);
  mkdirSync(folder, { recursive: true });
  const stem = `${position}-${slug(nodePath.basename(name, nodePath.extname(name)))}`;
  const suffix = MIME_TYPES.has(extension) ? extension : (EXTENSIONS.get(mimeType) ?? "");
  let fileName = `${stem}${suffix}`;

  for (let n = 2; existsSync(nodePath.join(folder, fileName)); n += 1) {
    fileName = `${stem}-${n}${suffix}`;
  }

  const id = newId();
  book.db
    .insert(r.receiptPhotos)
    .values({
      id,
      receiptId: input.receipt,
      position,
      fileName,
      mimeType,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      createdAt: nowMillis(),
    })
    .run();
  writeFileSync(nodePath.join(folder, fileName), bytes);

  return photoView(book, photoRow(book, id));
};

const pruneTrash = (book: Book) => {
  const trash = nodePath.join(bookPhotosDir(book), TRASH);

  if (!existsSync(trash)) {
    return;
  }

  const mentions = book.client.prepare(
    "SELECT 1 FROM undo_log WHERE instr(statement, ?) > 0 LIMIT 1",
  );

  for (const receiptId of readdirSync(trash)) {
    for (const row of book.db
      .select()
      .from(r.receiptPhotos)
      .where(eq(r.receiptPhotos.receiptId, receiptId))
      .all()) {
      photoFile(book, row);
    }

    if (mentions.get(receiptId) === undefined) {
      rmSync(nodePath.join(trash, receiptId), { recursive: true, force: true });
    }
  }
};

const moveToTrash = (book: Book, receiptId: string, fileName: string) => {
  const file = nodePath.join(receiptDir(book, receiptId), fileName);

  if (!existsSync(file)) {
    return;
  }

  mkdirSync(trashDir(book, receiptId), { recursive: true });
  renameSync(file, nodePath.join(trashDir(book, receiptId), fileName));
};

export const deletePhoto = (book: Book, id: string) => {
  const row = photoRow(book, id);
  book.db.delete(r.receiptPhotos).where(eq(r.receiptPhotos.id, id)).run();
  moveToTrash(book, row.receiptId, row.fileName);
  pruneTrash(book);

  return { deleted: id };
};

export const trashReceiptFolder = (book: Book, receiptId: string) => {
  const folder = receiptDir(book, receiptId);

  if (existsSync(folder)) {
    for (const name of readdirSync(folder)) {
      moveToTrash(book, receiptId, name);
    }

    rmSync(folder, { recursive: true, force: true });
  }

  pruneTrash(book);
};

export const photoContent = (book: Book, id: string, content: boolean) => {
  const photo = photoView(book, photoRow(book, id));

  if (!content) {
    return { ...photo, content: null };
  }

  if (!photo.exists) {
    return invalid(`The file ${photo.path} is missing`);
  }

  if (photo.size > INLINE_BYTES) {
    invalid("The photo is over 5 MB: read it from path");
  }

  return { ...photo, content: readFileSync(photo.path).toString("base64") };
};
