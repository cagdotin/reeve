import "./purchases-on.ts";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present, sha256 } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let folder: string;

let receipt: string;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-photos-" });
    book = (yield* s.call("create_book", { name: "Test" })).id;
    receipt = (yield* s.call("create_receipt", {
      book,
      date: "2026-10-10",
      payee: "Grocer",
      total: 100,
    })).receipt.id;
  }),
);

const receiptFolder = () => s.path.join(s.home, "receipts", book, receipt);

describe("receipt photos", () => {
  it.effect("copies a file into the receipts folder and lists it", () =>
    Effect.gen(function* copiesAFileIntoTheReceipts() {
      const source = s.path.join(folder, "IMG 0001.JPG");
      const digest = (yield* sha256(JPEG)).slice(0, 12);
      yield* s.files.writeFile(source, JPEG);
      const photo = yield* s.call("attach_receipt_photo", { book, receipt, path: source });
      expect(photo).toMatchObject({
        receiptId: receipt,
        position: 1,
        fileName: `1-img-0001-${digest}.jpg`,
        mimeType: "image/jpeg",
        size: JPEG.length,
        sha256: yield* sha256(JPEG),
        path: s.path.join(receiptFolder(), `1-img-0001-${digest}.jpg`),
        exists: true,
      });
      expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(JPEG);
      const second = yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: Buffer.from("%PDF-1.4").toString("base64"),
        fileName: "scan.pdf",
      });

      expect(second).toMatchObject({ position: 2, mimeType: "application/pdf" });
      expect(second.fileName).toMatch(/^2-scan-[0-9a-f]{12}\.pdf$/u);
      expect((yield* s.call("list_receipt_photos", { book, receipt })).map((p) => p.id)).toEqual([
        photo.id,
        second.id,
      ]);
      expect((yield* s.call("get_receipt", { book, id: receipt })).photos).toHaveLength(2);
      const read = yield* s.call("get_receipt_photo", { book, id: photo.id, content: true });
      expect(Buffer.from(present(read.content), "base64")).toEqual(JPEG);
      expect((yield* s.call("get_receipt_photo", { book, id: photo.id })).content).toBeNull();
      expect(present((yield* s.call("list_receipts", { book })).receipts[0]).photoCount).toBe(2);
    }),
  );

  it.effect("refuses what is not an image or a PDF", () =>
    Effect.gen(function* refusesWhatIsNotAnImage() {
      const source = s.path.join(folder, "notes.txt");
      yield* s.files.writeFileString(source, "hello");
      expect((yield* s.fails("attach_receipt_photo", { book, receipt, path: source }))._tag).toBe(
        "InvalidRequest",
      );
      expect((yield* s.fails("attach_receipt_photo", { book, receipt }))._tag).toBe(
        "InvalidRequest",
      );
      expect(
        (yield* s.fails("attach_receipt_photo", {
          book,
          receipt: "nope",
          content: "AA==",
          fileName: "a.png",
        }))._tag,
      ).toBe("NotFound");
    }),
  );

  it.effect("deletes a photo's file, and undo brings it back", () =>
    Effect.gen(function* deletesAPhotoSFileAnd() {
      const photo = yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: JPEG.toString("base64"),
        fileName: "a.jpg",
      });
      yield* s.call("delete_receipt_photo", { book, id: photo.id });
      expect(yield* s.files.exists(photo.path)).toBe(false);
      expect(yield* s.call("list_receipt_photos", { book, receipt })).toEqual([]);
      yield* s.call("undo", { book });
      const [restored] = yield* s.call("list_receipt_photos", { book, receipt });
      expect(restored).toMatchObject({ id: photo.id, exists: true });
      expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(JPEG);
    }),
  );

  it.effect("keeps two photos of one name apart through deletes and undo", () =>
    Effect.gen(function* keepsTwoPhotosOfOneName() {
      const attach = (bytes: Buffer) =>
        s.call("attach_receipt_photo", {
          book,
          receipt,
          content: bytes.toString("base64"),
          fileName: "image.jpg",
        });
      const shown = Effect.fnUntraced(function* shown() {
        const [photo] = yield* s.call("list_receipt_photos", { book, receipt });
        return Buffer.from(yield* s.files.readFile(present(photo).path));
      });
      const other = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);
      const first = yield* attach(JPEG);
      yield* s.call("delete_receipt_photo", { book, id: first.id });
      const second = yield* attach(other);
      yield* s.call("delete_receipt_photo", { book, id: second.id });
      yield* s.call("undo", { book });
      expect(yield* shown(), "the second photo is back").toEqual(other);
      yield* s.call("undo", { book });
      yield* s.call("undo", { book });
      expect(yield* shown(), "the first photo is back, with its own picture").toEqual(JPEG);
    }),
  );

  it.effect("refuses an image that can carry a script", () =>
    Effect.gen(function* refusesAnImageThatCanCarry() {
      const problem = yield* s.fails("attach_receipt_photo", {
        book,
        receipt,
        content: Buffer.from("<svg/>").toString("base64"),
        fileName: "a.svg",
        mimeType: "image/svg+xml",
      });
      expect(problem._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("deletes a receipt's folder with it, and undo restores it", () =>
    Effect.gen(function* deletesAReceiptSFolderWith() {
      const photo = yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: JPEG.toString("base64"),
        fileName: "a.jpg",
      });
      yield* s.call("delete_receipt", { book, id: receipt });
      expect(yield* s.files.exists(receiptFolder())).toBe(false);
      yield* s.call("undo", { book });
      const read = yield* s.call("get_receipt", { book, id: receipt });
      expect(read.photos[0]).toMatchObject({ id: photo.id, exists: true });
    }),
  );

  it.effect("forgets a deleted receipt's photos once undo can no longer bring them back", () =>
    Effect.gen(function* forgetsADeletedReceiptSPhotos() {
      yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: JPEG.toString("base64"),
        fileName: "a.jpg",
      });
      yield* s.call("delete_receipt", { book, id: receipt });
      const trash = s.path.join(s.home, "receipts", book, ".trash");
      expect(yield* s.files.readDirectory(trash)).toEqual([receipt]);
      for (let n = 0; n < 100; n += 1) {
        yield* s.call("set_note", { book, id: "budget-2026-01", note: `note ${n}` });
      }
      const other = (yield* s.call("create_receipt", { book, date: "2026-10-11", total: 1 }))
        .receipt.id;
      yield* s.call("delete_receipt", { book, id: other });
      expect(
        yield* s.files.exists(s.path.join(trash, receipt)),
        "Undo remembers 100 steps; after more, nothing can bring the receipt back.",
      ).toBe(false);
    }),
  );

  it.effect("removes a book's receipts folder with the book", () =>
    Effect.gen(function* removesABookSReceiptsFolder() {
      yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: JPEG.toString("base64"),
        fileName: "a.jpg",
      });
      expect(yield* s.files.exists(s.path.join(s.home, "receipts", book))).toBe(true);
      yield* s.call("delete_book", { id: book });
      expect(yield* s.files.exists(s.path.join(s.home, "receipts", book))).toBe(false);
    }),
  );

  it.effect("exports photos beside a backup and restores them", () =>
    Effect.gen(function* exportsPhotosBesideABackupAnd() {
      const photo = yield* s.call("attach_receipt_photo", {
        book,
        receipt,
        content: JPEG.toString("base64"),
        fileName: "a.jpg",
      });
      const path = s.path.join(folder, "backup.sqlite");
      const exported = yield* s.call("export_book", { book, path });
      expect(exported.photos).toBe(`${path}.receipts`);
      expect(
        Buffer.from(
          yield* s.files.readFile(s.path.join(`${path}.receipts`, receipt, photo.fileName)),
        ),
      ).toEqual(JPEG);
      const restored = yield* s.call("restore_book", { path, name: "Restored" });
      const [copy] = yield* s.call("list_receipt_photos", { book: restored.id, receipt });
      expect(copy).toMatchObject({
        exists: true,
        path: s.path.join(s.home, "receipts", restored.id, receipt, photo.fileName),
      });
      expect((yield* s.fails("export_book", { book, path }))._tag).toBe("InvalidRequest");
      const empty = (yield* s.call("create_book", { name: "Empty" })).id;
      expect(
        (yield* s.call("export_book", { book: empty, path: s.path.join(folder, "empty.sqlite") }))
          .photos,
      ).toBeNull();
    }),
  );
});
