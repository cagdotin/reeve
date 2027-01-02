// @effect-diagnostics nodeBuiltinImport:off -- Photos are stored and digested synchronously beside a node:sqlite transaction; Effect's Crypto digest is effectful.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import nodePath from "node:path";
import { InvalidRequest } from "@reeve/contract";
import { formatAmount, intToDay } from "@reeve/contract/rules";
import { and, asc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { invalid, newId, notFound, readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { homeOfBook, photoTrashDir, receiptsDir } from "../home.ts";
import { nextPlace } from "../ledger/order.ts";
import { lookalikeWithUpload } from "./duplicates.ts";
import type { Lookalike } from "./duplicates.ts";
import { formatDate } from "../rules/dates.ts";
import * as r from "./schema.ts";
import type { ReceiptPhoto } from "./types.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import type { Books } from "../books.ts";
import { atomically, inTransaction } from "../db/open.ts";
import { failure, inTurn, runInBook } from "../run-in-book.ts";
import type { DomainError } from "../run-in-book.ts";
import { recordAuthor } from "../step-authors.ts";
import { isConverted, toJpeg } from "./photo-conversion.ts";
import { photoKindOf } from "./photo-kind.ts";
import type { PhotoKind } from "./photo-kind.ts";

type PhotoRow = typeof r.receiptPhotos.$inferSelect;

const MAX_BYTES = 50 * 1024 * 1024;

const DIGEST_IN_NAME = 12;

const INLINE_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<PhotoKind, readonly [string, ...string[]]> = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "image/gif": [".gif"],
  "image/heic": [".heic", ".heif"],
  "image/tiff": [".tiff", ".tif"],
  "application/pdf": [".pdf"],
};

const bookPhotosDir = (book: Book) => receiptsDir(homeOfBook(book.file), book.id);

const receiptDir = (book: Book, receiptId: string) => nodePath.join(bookPhotosDir(book), receiptId);

const bookTrashDir = (book: Book) => photoTrashDir(bookPhotosDir(book));

const trashDir = (book: Book, receiptId: string) => nodePath.join(bookTrashDir(book), receiptId);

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
  if (!existsSync(bookTrashDir(book))) {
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

const photoRow = (book: Book, id: string): PhotoRow =>
  book.db.select().from(r.receiptPhotos).where(eq(r.receiptPhotos.id, id)).get() ??
  notFound("receipt photo", id);

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "")
    .slice(0, 40) || "photo";

interface PhotoBytes {
  readonly bytes: Buffer;
  readonly name: string;
}

interface Upload extends PhotoBytes {
  readonly kind: PhotoKind;
}

interface Photo extends Upload {
  readonly uploadSha256: string;
}

const digestOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const photoFromPath = (path: string, fileName: string | undefined): PhotoBytes => {
  if (!existsSync(path) || !statSync(path).isFile()) {
    invalid(`${path} is not a file`);
  }
  if (statSync(path).size > MAX_BYTES) {
    invalid("A photo may be at most 50 MB");
  }
  return { bytes: readFileSync(path), name: fileName ?? nodePath.basename(path) };
};

const readPhoto = (source: BookInput<"attach_receipt_photo">): PhotoBytes => {
  if (source.path !== undefined) {
    if (source.content !== undefined) {
      invalid("Give a path or content, not both");
    }
    return photoFromPath(nodePath.resolve(source.path), source.fileName);
  }
  if (source.content === undefined) {
    return invalid("Give a path or base64 content");
  }
  return { bytes: Buffer.from(source.content, "base64"), name: source.fileName ?? "photo" };
};

const readUpload = (input: BookInput<"attach_receipt_photo">): Upload => {
  const { bytes, name } = readPhoto(input);
  if (bytes.length === 0) {
    invalid("The photo is empty");
  }
  if (bytes.length > MAX_BYTES) {
    invalid("A photo may be at most 50 MB");
  }
  const kind = photoKindOf(bytes);
  if (kind === undefined) {
    return invalid(
      `${name} is no photo reeve knows: attach a JPEG, PNG, WebP, GIF, HEIC or TIFF image, or a PDF`,
    );
  }
  return { bytes, name, kind };
};

const preparePhoto = Effect.fnUntraced(function* preparePhoto(
  input: BookInput<"attach_receipt_photo">,
): Effect.fn.Return<Photo, DomainError> {
  const upload = yield* Effect.try({ try: () => readUpload(input), catch: failure });
  const uploadSha256 = digestOf(upload.bytes);
  return isConverted(upload.kind)
    ? {
        name: upload.name,
        bytes: yield* toJpeg(upload.bytes, upload.kind, upload.name),
        kind: "image/jpeg",
        uploadSha256,
      }
    : { ...upload, uploadSha256 };
});

const fileNameOf = (position: number, sha256: string, { name, kind }: Photo) => {
  const extension = nodePath.extname(name);
  const own = extension.toLowerCase();
  const suffix = EXTENSIONS[kind].includes(own) ? own : EXTENSIONS[kind][0];
  const stem = slug(nodePath.basename(name, extension));
  return `${position}-${sha256.slice(0, DIGEST_IN_NAME)}-${stem}${suffix}`;
};

const attachedAlready = (book: Book, receiptId: string, uploadSha256: string) =>
  book.db
    .select()
    .from(r.receiptPhotos)
    .where(
      and(eq(r.receiptPhotos.receiptId, receiptId), eq(r.receiptPhotos.uploadSha256, uploadSha256)),
    )
    .orderBy(asc(r.receiptPhotos.position))
    .all()
    .map((row) => photoView(book, row))
    .find((photo) => photo.exists);

const describeReceipt = (book: Book, { store, date, total }: Lookalike) => {
  const settings = readSettings(book.db);
  const day = formatDate(intToDay(date), settings.dateFormat);
  return [store, day, formatAmount(total, settings)].filter(Boolean).join(", ");
};

const refuseCopiedReceipt = (book: Book, receiptId: string, { name, uploadSha256 }: Photo) => {
  const other = lookalikeWithUpload(book, receiptId, uploadSha256);
  if (other !== undefined) {
    throw new InvalidRequest({
      message: `${name} is already on receipt ${other.id}, which has the same day and total. If they are the same purchase, delete this receipt (${receiptId}). If they are two purchases, link each to its own transaction, then attach the photo`,
      userMessage: `${name} is already on another receipt with the same day and total: ${describeReceipt(book, other)}. If they are the same purchase, delete this receipt. If they are two purchases, link each to its own transaction, or confirm the link reeve made, then attach the photo`,
    });
  }
};

const insertPhoto = (book: Book, receiptId: string, photo: Photo): PhotoRow => {
  const position = nextPlace(
    book.db,
    r.receiptPhotos,
    r.receiptPhotos.position,
    eq(r.receiptPhotos.receiptId, receiptId),
  );
  const sha256 = digestOf(photo.bytes);
  return book.db
    .insert(r.receiptPhotos)
    .values({
      id: newId(),
      receiptId,
      position,
      fileName: fileNameOf(position, sha256, photo),
      mimeType: photo.kind,
      size: photo.bytes.length,
      sha256,
      uploadSha256: photo.uploadSha256,
      createdAt: nowMillis(),
    })
    .returning()
    .get();
};

const attempted = (book: Book, work: string, run: () => void) => {
  try {
    run();
  } catch (error) {
    book.report(`could not ${work}`, error);
  }
};

const pruneReceiptTrash = (book: Book, receiptId: string) => {
  const isUndoable = book.client.prepare(
    "SELECT 1 FROM undo_log WHERE instr(statement, ?) > 0 AND instr(statement, ?) > 0 LIMIT 1",
  );
  const folder = trashDir(book, receiptId);
  for (const name of readdirSync(folder)) {
    if (isUndoable.get(receiptId, name) === undefined) {
      rmSync(nodePath.join(folder, name), { recursive: true, force: true });
    }
  }
  if (readdirSync(folder).length === 0) {
    rmdirSync(folder);
  }
};

const pruneTrash = (book: Book) => {
  const trash = bookTrashDir(book);
  if (!existsSync(trash)) {
    return;
  }
  restorePhotoFiles(book);
  for (const entry of readdirSync(trash, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      pruneReceiptTrash(book, entry.name);
    } else {
      rmSync(nodePath.join(trash, entry.name), { force: true });
    }
  }
};

const removeUnnamed = (book: Book, receiptId: string, fileName: string) => {
  const named = book.db
    .select({ id: r.receiptPhotos.id })
    .from(r.receiptPhotos)
    .where(and(eq(r.receiptPhotos.receiptId, receiptId), eq(r.receiptPhotos.fileName, fileName)))
    .get();
  if (named === undefined) {
    rmSync(nodePath.join(receiptDir(book, receiptId), fileName), { force: true });
  }
};

type RequireReceipt = (book: Book, receipt: string) => Pick<ReceiptPhoto, "id">;

const savePhoto = (
  book: Book,
  receiptId: string,
  photo: Photo,
  requireReceipt: RequireReceipt,
): ReceiptPhoto => {
  let written: string | undefined;
  const write = () => {
    requireReceipt(book, receiptId);
    const attached = attachedAlready(book, receiptId, photo.uploadSha256);
    if (attached !== undefined) {
      return attached;
    }
    refuseCopiedReceipt(book, receiptId, photo);
    const row = insertPhoto(book, receiptId, photo);
    mkdirSync(receiptDir(book, receiptId), { recursive: true });
    written = row.fileName;
    writeFileSync(nodePath.join(receiptDir(book, receiptId), written), photo.bytes);
    return photoView(book, row);
  };
  try {
    return inTransaction(book.client, write, { onStep: recordAuthor(book) });
  } catch (error) {
    const left = written;
    if (left !== undefined) {
      attempted(book, `remove the photo ${left}, which was not saved`, () => {
        atomically(book.client, () => {
          removeUnnamed(book, receiptId, left);
        });
      });
    }
    throw error;
  }
};

export const attachPhoto = Effect.fn("receipts.attachPhoto")(
  function* attachPhoto(
    books: Books["Service"],
    book: Pick<Book, "id">,
    input: BookInput<"attach_receipt_photo">,
    requireReceipt: RequireReceipt,
  ): Effect.fn.Return<ReceiptPhoto, DomainError> {
    yield* runInBook(books, book, true, (current) => requireReceipt(current, input.receipt));
    const photo = yield* preparePhoto(input);
    return yield* inTurn(books, book.id, (current) =>
      Effect.try({
        try: () => {
          const saved = savePhoto(current, input.receipt, photo, requireReceipt);
          attempted(current, "empty the trash of receipt photos", () => {
            atomically(current.client, () => {
              pruneTrash(current);
            });
          });
          return saved;
        },
        catch: failure,
      }),
    );
  },
  Effect.catchTag("BankError", Effect.die),
);

const moveToTrash = (book: Book, receiptId: string, fileName: string) => {
  const file = nodePath.join(receiptDir(book, receiptId), fileName);
  if (!existsSync(file)) {
    return;
  }
  mkdirSync(trashDir(book, receiptId), { recursive: true });
  renameSync(file, nodePath.join(trashDir(book, receiptId), fileName));
};

export const keepingPhotoFiles = (book: Book, reverse: () => boolean): boolean => {
  const rows = () => book.db.select().from(r.receiptPhotos).all();
  const before = rows();
  const done = reverse();
  const after = rows();
  const kept = new Set(after.map((row) => row.id));
  for (const row of before.filter(({ id }) => !kept.has(id))) {
    attempted(book, `move the photo ${row.fileName} to the trash`, () => {
      moveToTrash(book, row.receiptId, row.fileName);
    });
  }
  if (existsSync(bookTrashDir(book))) {
    for (const row of after) {
      attempted(book, `bring back the photo ${row.fileName}`, () => {
        photoFile(book, row);
      });
    }
  }
  return done;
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
