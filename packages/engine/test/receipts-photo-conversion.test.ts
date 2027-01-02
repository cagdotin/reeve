import "./purchases-on.ts";
import { Effect, Fiber, Schedule } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Caller } from "../src/step-authors.ts";
import { PhotoConverter } from "../src/receipts/photo-conversion.ts";
import { migrations } from "../src/db/migrations.gen.ts";
import { openDatabase } from "../src/db/open.ts";
import { scratch, sha256 } from "./helpers.ts";
import type { Input, Scratch } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";
import { PICTURE, jpegPicture, tiff } from "./photo-files.ts";

let s: Scratch;

let book: string;

let receipt: string;

let heic: Buffer;

let hasConverter = false;

const SIPS = "/usr/bin/sips";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    receipt = (yield* s.call("create_receipt", { book, date: "2026-10-10", total: 100 })).receipt
      .id;
    heic = Buffer.from(
      yield* s.files.readFile(s.path.join(import.meta.dirname, "fixtures", "turned-right.heic")),
    );
    hasConverter = yield* s.files.exists(SIPS);
  }),
);

const upload = (bytes: Buffer, fileName: string) =>
  ({
    book,
    receipt,
    content: bytes.toString("base64"),
    fileName,
  }) satisfies Input<"attach_receipt_photo">;

const filesOfBook = Effect.fnUntraced(function* filesOfBook() {
  const folder = s.path.join(s.home, "receipts", book);
  return (yield* s.files.exists(folder))
    ? yield* s.files
        .readDirectory(folder, { recursive: true })
        .pipe(Effect.map((names) => names.filter((name) => /\.[a-z]+$/u.test(name))))
    : [];
});

const converter = Effect.fnUntraced(function* converter(script: string) {
  const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-converter-" });
  const program = s.path.join(folder, "convert");
  const log = s.path.join(folder, "target");
  const go = s.path.join(folder, "go");
  yield* s.files.writeFileString(
    program,
    `#!/bin/sh\nprintf %s "$6" > "${log}.part"; mv "${log}.part" "${log}"\n${script.replaceAll("$GO", go)}\n`,
    { mode: 0o755 },
  );
  return { program, log, go };
});

const MAKES_A_JPEG = String.raw`printf '\377\330\377\331' > "$6"`;

const WAITS = 'while [ ! -e "$GO" ]; do sleep 0.05; done';

const started = (log: string) =>
  s.files
    .readFileString(log)
    .pipe(Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 100 }));

describe("what a file is", () => {
  it.effect("is told by its bytes, whatever it is called, and it is stored as it came", () =>
    Effect.gen(function* isToldByItsBytes() {
      const { program, log } = yield* converter(MAKES_A_JPEG);
      for (const [bytes, mimeType, ending] of [
        [JPEG, "image/jpeg", "jpg"],
        [Buffer.from("89504e470d0a1a0a00", "hex"), "image/png", "png"],
        [Buffer.from("RIFF1234WEBPVP8 "), "image/webp", "webp"],
        [Buffer.from("GIF89a1"), "image/gif", "gif"],
        [Buffer.from("%PDF-1.4 two pages"), "application/pdf", "pdf"],
      ] as const) {
        const photo = yield* s
          .call("attach_receipt_photo", upload(bytes, "x.heic"))
          .pipe(Effect.provideService(PhotoConverter, { program, timeoutMs: 30_000 }));
        expect(photo.mimeType).toBe(mimeType);
        expect(photo.fileName).toMatch(new RegExp(String.raw`-x\.${ending}$`, "u"));
        expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(bytes);
      }
      expect(yield* s.files.exists(log), "nothing was converted").toBe(false);
    }),
  );

  it.effect("has to be known, whatever its name claims", () =>
    Effect.gen(function* hasToBeKnown() {
      for (const name of ["a.jpg", "a.heic", "a.pdf"]) {
        const problem = yield* s.fails("attach_receipt_photo", upload(Buffer.from("hello"), name));
        expect(problem._tag).toBe("InvalidRequest");
        expect(problem.message).toContain(`${name} is no photo reeve knows`);
      }
      expect(yield* filesOfBook()).toEqual([]);
    }),
  );
});

describe("a photo no browser shows", () => {
  it.effect("is kept as the JPEG made of it, whatever it was called", (context) =>
    Effect.gen(function* isKeptAsTheJpeg() {
      context.skip(!hasConverter, "needs macOS's sips");
      const other = (yield* s.call("create_receipt", { book, date: "2026-10-11", total: 100 }))
        .receipt.id;
      for (const given of [
        upload(heic, "IMG 0001.HEIC"),
        { ...upload(heic, "IMG 0001.jpg"), receipt: other },
      ]) {
        const photo = yield* s.call("attach_receipt_photo", given);
        const stored = Buffer.from(yield* s.files.readFile(photo.path));
        expect(photo).toMatchObject({
          mimeType: "image/jpeg",
          size: stored.length,
          sha256: yield* sha256(Buffer.from(stored)),
        });
        expect(photo.fileName).toBe(`${photo.position}-${photo.sha256.slice(0, 12)}-img-0001.jpg`);
        expect(
          jpegPicture(stored),
          "The picture lies on its side, and the JPEG says to turn it, as the HEIC did.",
        ).toEqual({ ...PICTURE, orientation: 6 });
      }
      expect(yield* filesOfBook(), "The HEIC itself is not kept.").toHaveLength(2);
    }),
  );

  it.effect("remembers what was uploaded, for a JPEG too", () =>
    Effect.gen(function* remembersWhatWasUploaded() {
      const uploads = hasConverter ? [heic, JPEG] : [JPEG];
      for (const bytes of uploads) {
        yield* s.call("attach_receipt_photo", upload(bytes, "a.jpg"));
      }
      const { client, close } = openDatabase(s.path.join(s.home, "books", `${book}.sqlite`));
      expect(
        client.prepare("SELECT upload_sha256 FROM receipt_photos ORDER BY position").all(),
      ).toEqual(
        (yield* Effect.all(uploads.map((bytes) => sha256(Buffer.from(bytes))))).map((digest) => ({
          upload_sha256: digest,
        })),
      );
      close();
    }),
  );

  it.effect("turns a TIFF into a JPEG the right way up", (context) =>
    Effect.gen(function* turnsATiffIntoAJpeg() {
      context.skip(!hasConverter, "needs macOS's sips");
      const photo = yield* s.call("attach_receipt_photo", upload(tiff([8]), "scan.tif"));
      expect(photo.mimeType).toBe("image/jpeg");
      expect(jpegPicture(Buffer.from(yield* s.files.readFile(photo.path)))).toEqual({
        width: 16,
        height: 8,
        orientation: 8,
      });
    }),
  );

  it.effect("is refused when it is a TIFF of several pages, since only one would be kept", () =>
    Effect.gen(function* isRefusedWhenItHasPages() {
      const { program } = yield* converter("exit 1");
      const problem = yield* s
        .fails("attach_receipt_photo", upload(tiff([1, 1]), "fax.tiff"))
        .pipe(Effect.provideService(PhotoConverter, { program, timeoutMs: 30_000 }));
      expect(problem._tag).toBe("InvalidRequest");
      expect(problem.message).toContain("several pages");
      expect(yield* filesOfBook()).toEqual([]);
    }),
  );

  it.effect("is refused when it is a TIFF cut short, which the converter would fill up", () =>
    Effect.gen(function* isRefusedWhenItIsCutShort() {
      const { program } = yield* converter(MAKES_A_JPEG);
      const whole = tiff([1]);
      const withConverter = Effect.provideService(PhotoConverter, { program, timeoutMs: 30_000 });
      for (const length of [6, 40, 150, whole.length / 2, whole.length - 1]) {
        const problem = yield* s
          .fails("attach_receipt_photo", upload(whole.subarray(0, length), "cut.tiff"))
          .pipe(withConverter);
        expect(problem._tag, `${length} bytes`).toBe("InvalidRequest");
        expect(problem.message).toContain("could not read cut.tiff");
      }
      expect(yield* filesOfBook()).toEqual([]);
      yield* s.call("attach_receipt_photo", upload(whole, "whole.tiff")).pipe(withConverter);
      expect(yield* filesOfBook(), "the whole one is taken").toHaveLength(1);
    }),
  );

  it.effect("is not converted for a receipt that does not exist", () =>
    Effect.gen(function* isNotConvertedForNoReceipt() {
      const { program, log } = yield* converter(MAKES_A_JPEG);
      const problem = yield* s
        .fails("attach_receipt_photo", { ...upload(heic, "a.heic"), receipt: "nope" })
        .pipe(Effect.provideService(PhotoConverter, { program, timeoutMs: 30_000 }));
      expect(problem._tag).toBe("NotFound");
      expect(yield* s.files.exists(log)).toBe(false);
    }),
  );

  it.live("is not kept when its receipt was deleted while it was converted", () =>
    Effect.gen(function* isNotKeptWithoutItsReceipt() {
      const { program, log, go } = yield* converter(`${WAITS}\n${MAKES_A_JPEG}`);
      const attaching = yield* s
        .fails("attach_receipt_photo", upload(heic, "a.heic"))
        .pipe(
          Effect.provideService(PhotoConverter, { program, timeoutMs: 10_000 }),
          Effect.forkScoped,
        );
      yield* started(log);
      yield* s.call("delete_receipt", { book, id: receipt });
      yield* s.files.writeFileString(go, "");
      expect((yield* Fiber.join(attaching))._tag).toBe("NotFound");
      expect(yield* filesOfBook()).toEqual([]);
      const { client, close } = openDatabase(s.path.join(s.home, "books", `${book}.sqlite`));
      expect(client.prepare("SELECT id FROM receipt_photos").all()).toEqual([]);
      close();
    }),
  );

  it.effect("is refused when it is damaged, and nothing is kept", (context) =>
    Effect.gen(function* isRefusedWhenItIsDamaged() {
      context.skip(!hasConverter, "needs macOS's sips");
      for (const [bytes, name] of [
        [heic.subarray(0, -200), "cut.heic"],
        [heic.subarray(0, 100), "stub.heic"],
      ] as const) {
        const problem = yield* s.fails("attach_receipt_photo", upload(bytes, name));
        expect(problem._tag, name).toBe("InvalidRequest");
        expect(problem.message).toContain(`could not read ${name}`);
      }
      expect(yield* s.call("list_receipt_photos", { book, receipt })).toEqual([]);
      expect(yield* filesOfBook()).toEqual([]);
    }),
  );

  it.effect("is refused with what to do where nothing can convert it", () =>
    Effect.gen(function* isRefusedWithWhatToDo() {
      const nowhere = { program: s.path.join(s.home, "no-sips"), timeoutMs: 30_000 };
      for (const given of [upload(heic, "a.jpg"), upload(tiff([1]), "a.tiff")]) {
        const problem = yield* s
          .fails("attach_receipt_photo", given)
          .pipe(Effect.provideService(PhotoConverter, nowhere));
        expect(problem._tag).toBe("InvalidRequest");
        expect(problem.message).toContain("only macOS can read");
      }
      expect(yield* s.call("list_receipt_photos", { book, receipt })).toEqual([]);
      expect(yield* filesOfBook()).toEqual([]);
      const jpeg = yield* s
        .call("attach_receipt_photo", upload(JPEG, "a.jpg"))
        .pipe(Effect.provideService(PhotoConverter, nowhere));
      expect(jpeg.exists, "A JPEG needs no converter.").toBe(true);
    }),
  );

  it.live("is given up on when the converter hangs, and its working folder goes", () =>
    Effect.gen(function* isGivenUpOn() {
      const { program, log } = yield* converter("exec sleep 60");
      const problem = yield* s
        .fails("attach_receipt_photo", upload(heic, "a.heic"))
        .pipe(Effect.provideService(PhotoConverter, { program, timeoutMs: 1000 }));
      expect(problem._tag).toBe("InvalidRequest");
      const target = yield* s.files.readFileString(log);
      expect(yield* s.files.exists(s.path.dirname(target))).toBe(false);
    }),
  );

  it.live("lets other changes to the book through while it is converted", () =>
    Effect.gen(function* letsOtherChangesThrough() {
      const { program, log, go } = yield* converter(WAITS);
      const attaching = yield* s
        .fails("attach_receipt_photo", upload(heic, "a.heic"))
        .pipe(
          Effect.provideService(PhotoConverter, { program, timeoutMs: 4000 }),
          Effect.forkScoped,
        );
      yield* started(log);
      yield* s.call("set_note", { book, id: "budget-2026-01", note: "meanwhile" });
      expect(attaching.pollUnsafe(), "The photo is still being converted.").toBeUndefined();
      yield* s.files.writeFileString(go, "");
      yield* Fiber.join(attaching);
    }),
  );
});

const REFUSE_PHOTOS = `
  CREATE TABLE refuses (id TEXT REFERENCES refuses_nothing(id) DEFERRABLE INITIALLY DEFERRED);
  CREATE TABLE refuses_nothing (id TEXT PRIMARY KEY);
  CREATE TRIGGER refuse_commit AFTER INSERT ON receipt_photos BEGIN
    INSERT INTO refuses VALUES ('nothing');
  END;`;

const changeBook = (sql: string) => {
  const { client, close } = openDatabase(s.path.join(s.home, "books", `${book}.sqlite`));
  client.exec(sql);
  close();
};

describe("the files of photos", () => {
  it.effect("follow undo and redo of adding and deleting one", () =>
    Effect.gen(function* followUndoAndRedo() {
      const photo = yield* s.call("attach_receipt_photo", upload(JPEG, "a.jpg"));
      const isThere = () => s.files.exists(photo.path);
      yield* s.call("undo", { book });
      expect(yield* isThere(), "adding it was undone").toBe(false);
      yield* s.call("redo", { book });
      expect(yield* isThere(), "adding it was redone").toBe(true);
      expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(JPEG);
      yield* s.call("delete_receipt_photo", { book, id: photo.id });
      yield* s.call("undo", { book });
      expect(yield* isThere(), "deleting it was undone").toBe(true);
      yield* s.call("redo", { book });
      expect(yield* isThere(), "deleting it was redone").toBe(false);
    }),
  );

  it.effect("leave none behind when the photo cannot be saved", () =>
    Effect.gen(function* leaveNoneBehind() {
      changeBook(REFUSE_PHOTOS);
      yield* s.fails("attach_receipt_photo", upload(JPEG, "a.jpg"));
      expect(yield* filesOfBook()).toEqual([]);
    }),
  );

  it.effect("stay when the photo cannot be saved but another one names the same file", () =>
    Effect.gen(function* stayForAnother() {
      const photo = yield* s.call("attach_receipt_photo", upload(JPEG, "a.jpg"));
      const nextName = photo.fileName.replace("1-", "2-");
      const path = s.path.join(s.path.dirname(photo.path), nextName);
      yield* s.files.rename(photo.path, path);
      changeBook(
        `UPDATE receipt_photos SET file_name = '${nextName}', upload_sha256 = 'a HEIC'; ${REFUSE_PHOTOS}`,
      );
      yield* s.fails("attach_receipt_photo", upload(JPEG, "a.jpg"));
      expect(yield* s.files.exists(path)).toBe(true);
    }),
  );

  it.effect("that cannot be moved do not make an undo that happened look failed", () =>
    Effect.gen(function* cannotBeMoved() {
      const photo = yield* s.call("attach_receipt_photo", upload(JPEG, "a.jpg"));
      const trash = s.path.join(s.home, "receipts", book, ".trash");
      yield* s.files.writeFileString(trash, "in the way");
      expect(yield* s.call("undo", { book })).toEqual({ done: true });
      expect(yield* s.call("list_receipt_photos", { book, receipt })).toEqual([]);
      expect(yield* s.files.exists(photo.path), "it could not be moved").toBe(true);
      expect(yield* s.call("redo", { book })).toEqual({ done: true });
      const second = yield* s.call("attach_receipt_photo", upload(JPEG, "b.jpg"));
      expect(second.exists, "nor does the trash stop another photo").toBe(true);
    }),
  );

  it.effect("leave the trash once neither undo nor redo can bring them back", () =>
    Effect.gen(function* leaveTheTrash() {
      const trash = s.path.join(s.home, "receipts", book, ".trash", receipt);
      const undone = yield* s.call("attach_receipt_photo", upload(JPEG, "undone.jpg"));
      yield* s.call("undo", { book });
      expect(yield* s.files.readDirectory(trash)).toEqual([undone.fileName]);
      const deleted = yield* s.call("attach_receipt_photo", upload(JPEG, "deleted.jpg"));
      expect(yield* s.files.exists(trash), "a new step ends redo").toBe(false);

      yield* s.call("undo", { book });
      yield* s.call("redo", { book });
      yield* s.call("delete_receipt_photo", { book, id: deleted.id });
      yield* s.files.writeFileString(s.path.join(trash, undone.fileName), "left over");
      yield* s.call("attach_receipt_photo", upload(JPEG, "last.jpg"));
      expect(
        yield* s.files.readDirectory(trash),
        "undo can bring back the deleted one of this receipt, not the other",
      ).toEqual([deleted.fileName]);
    }),
  );

  it.effect("go when the caller who added one undoes it, and stay for another caller", () =>
    Effect.gen(function* undoByCaller() {
      const photo = yield* s
        .call("attach_receipt_photo", upload(JPEG, "a.jpg"))
        .pipe(Effect.provideService(Caller, "agent"));
      expect((yield* s.fails("undo", { book, by: "someone else" }))._tag).toBe("InvalidRequest");
      expect(yield* s.files.exists(photo.path)).toBe(true);
      expect(yield* s.call("undo", { book, by: "agent" })).toEqual({ done: true });
      expect(yield* s.files.exists(photo.path)).toBe(false);
    }),
  );
});

const OLDER_PHOTO_COLUMNS =
  "id, receipt_id, position, file_name, mime_type, size, sha256, created_at";

const BEFORE_UPLOAD_HASH = migrations.findIndex((each) => each.sql.includes("upload_sha256"));

interface OlderPhoto {
  readonly id: string;
  readonly position: number;
  readonly fileName: string;
  readonly bytes: Buffer;
  readonly sha256: string;
}

const olderValues = ({ id, position, fileName, bytes, sha256: digest }: OlderPhoto) =>
  `'${id}', 'paper', ${position}, '${fileName}', 'image/jpeg', ${bytes.length}, '${digest}', 0`;

const olderBook = Effect.fnUntraced(function* olderBook() {
  const photo = Effect.fnUntraced(function* photo(position: number) {
    const bytes = Buffer.concat([JPEG, Buffer.from([position])]);
    const fileName = `${position}-img-978${position}.jpg`;
    const digest = yield* sha256(bytes);
    return { id: `photo-${position}`, position, fileName, bytes, sha256: digest };
  });
  const kept = yield* photo(1);
  const deleted = yield* photo(2);
  const photosFolder = s.path.join(s.home, "receipts", "older");
  for (const [folder, { fileName, bytes }] of [
    [s.path.join(photosFolder, "paper"), kept],
    [s.path.join(photosFolder, ".trash", "paper"), deleted],
  ] as const) {
    yield* s.files.makeDirectory(folder, { recursive: true });
    yield* s.files.writeFile(s.path.join(folder, fileName), bytes);
  }
  const putBack = `INSERT INTO "receipt_photos" (rowid, ${OLDER_PHOTO_COLUMNS.replaceAll(/\w+/gu, '"$&"')}) VALUES (9, ${olderValues(deleted)})`;
  const file = s.path.join(s.home, "books", "older.sqlite");
  writeOlderBook(
    file,
    BEFORE_UPLOAD_HASH,
    `INSERT OR IGNORE INTO undo_state (id, group_id, stack, active) VALUES (1, 1, 'undo', 0);
     INSERT INTO settings (key, value) VALUES ('homeInitializedVersion', '1');
     INSERT INTO receipts (id, date, total, created_at) VALUES ('paper', 20260101, 1, 0);
     INSERT INTO receipt_photos (${OLDER_PHOTO_COLUMNS}) VALUES (${olderValues(kept)});
     INSERT INTO undo_log (group_id, stack, statement)
       VALUES (1, 'undo', '${putBack.replaceAll("'", "''")}');`,
  );
  return { file, kept, deleted };
});

describe("photos attached before reeve kept the upload's hash", () => {
  it.effect("still show, go, come back and are exported under their old names", () =>
    Effect.gen(function* stillWork() {
      const { kept } = yield* olderBook();
      const older = { book: "older", receipt: "paper" };
      const shown = Effect.fnUntraced(function* shown(of: typeof older) {
        const photos = yield* s.call("list_receipt_photos", of);
        return yield* Effect.all(
          photos.map(({ fileName, exists, path }) =>
            s.files
              .readFile(path)
              .pipe(Effect.map((bytes) => ({ fileName, exists, bytes: Buffer.from(bytes) }))),
          ),
        );
      });
      const asAttached = [{ fileName: "1-img-9781.jpg", exists: true, bytes: kept.bytes }];
      expect(yield* shown(older)).toEqual(asAttached);

      yield* s.call("delete_receipt_photo", { book: "older", id: kept.id });
      const file = s.path.join(s.home, "receipts", "older", "paper", kept.fileName);
      expect(yield* s.files.exists(file)).toBe(false);
      yield* s.call("undo", { book: "older" });
      expect(yield* shown(older), "undo brings it back").toEqual(asAttached);

      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-export-" });
      const path = s.path.join(folder, "older-copy.sqlite");
      yield* s.call("export_book", { book: "older", path });
      const restored = yield* s.call("restore_book", { path, name: "Restored" });
      expect(yield* shown({ book: restored.id, receipt: "paper" })).toEqual(asAttached);
    }),
  );

  it.effect("come back with their hash when a deletion from before is undone", () =>
    Effect.gen(function* comeBackWithTheirHash() {
      const { file, kept, deleted } = yield* olderBook();
      yield* s.call("list_receipt_photos", { book: "older", receipt: "paper" });
      const hashes = () => {
        const { client, close } = openDatabase(file);
        const rows = client
          .prepare("SELECT upload_sha256 AS hash FROM receipt_photos ORDER BY position")
          .all();
        close();
        return rows;
      };
      expect(hashes()).toEqual([{ hash: kept.sha256 }]);
      yield* s.call("undo", { book: "older" });
      expect(hashes()).toEqual([{ hash: kept.sha256 }, { hash: deleted.sha256 }]);
      const photos = yield* s.call("list_receipt_photos", { book: "older", receipt: "paper" });
      expect(photos.map((photo) => photo.exists)).toEqual([true, true]);
      yield* s.call("redo", { book: "older" });
      expect(hashes()).toEqual([{ hash: kept.sha256 }]);
    }),
  );
});
