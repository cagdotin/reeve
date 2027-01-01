import "./purchases-on.ts";
import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { present, reopen, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

let s: Scratch;

let receipt: string;

const openOn = Effect.fnUntraced(function* openOn(day: number, payee?: string) {
  vi.setSystemTime(Date.UTC(2026, 0, 1, 12) + (day - 1) * DAY_MS);
  const opened = yield* reopen(s.home);
  const [listed] = yield* opened.call("list_books");
  if (payee !== undefined) {
    yield* opened.call("create_payee", { book: "test", name: payee });
  }
  return listed?.backupProblem;
}, Effect.scoped);

const bytesOf = (content: string) => `%PDF-${content}`;

const attach = (content: string) =>
  s.call("attach_receipt_photo", {
    book: "test",
    receipt,
    content: Buffer.from(bytesOf(content)).toString("base64"),
    fileName: `${content}.pdf`,
  });

const backups = (...parts: string[]) => s.path.join(s.home, "backups", "test", ...parts);

const pooled = Effect.suspend(() =>
  s.files.exists(backups("receipts", receipt)).pipe(
    Effect.flatMap((exists) =>
      exists ? s.files.readDirectory(backups("receipts", receipt)) : Effect.succeed([]),
    ),
    Effect.map((names) => names.toSorted()),
  ),
);

const copies = Effect.suspend(() =>
  s.call("check_book", { id: "test" }).pipe(Effect.map((check) => check.backups)),
);

beforeEach(() =>
  Effect.gen(function* setUp() {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12));
    s = yield* scratch;
    yield* s.call("create_book", { name: "Test" });
    receipt = (yield* s.call("create_receipt", { book: "test", date: "2026-01-01", total: 100 }))
      .receipt.id;
  }),
);

afterEach(() => {
  vi.useRealTimers();
});

describe("the photos of the automatic backups", () => {
  it.effect("are kept once for all copies, until no copy names them", () =>
    Effect.gen(function* keptOnce() {
      const first = yield* attach("first");
      const second = yield* attach("second");
      const both = [first.fileName, second.fileName].toSorted();
      yield* openOn(1, "payee 1");
      expect(yield* pooled).toEqual(both);
      yield* s.files.writeFileString(backups("receipts", ".DS_Store"), "not a photo");
      yield* s.call("delete_receipt_photo", { book: "test", id: first.id });
      expect(yield* openOn(2, "payee 2")).toBeUndefined();
      expect(yield* pooled, "the copy of the first day names it").toEqual(both);
      const [, firstDay] = yield* copies;
      yield* s.files.remove(present(firstDay).path);
      yield* openOn(3, "payee 3");
      expect(yield* pooled).toEqual([second.fileName]);
      yield* s.call("delete_receipt", { book: "test", id: receipt });
      for (const { path } of yield* copies) {
        yield* s.files.remove(path);
      }
      yield* openOn(4, "payee 4");
      expect(yield* s.files.readDirectory(backups("receipts"))).toEqual([".DS_Store"]);
    }),
  );

  it.effect("come back with the copy that names them, also of a deleted book", () =>
    Effect.gen(function* comeBack() {
      const kept = yield* attach("kept");
      const deleted = yield* attach("deleted");
      yield* s.call("delete_receipt_photo", { book: "test", id: deleted.id });
      yield* openOn(1);
      expect(yield* pooled, "a restored copy cannot undo the deletion").toEqual([kept.fileName]);
      const { path } = present((yield* copies)[0]);
      yield* s.call("delete_book", { id: "test" });
      const restored = yield* s.call("restore_book", { path });
      expect(restored.missingPhotos).toEqual([]);
      const { photos } = yield* s.call("get_receipt", { book: restored.id, id: receipt });
      expect(photos).toHaveLength(1);
      expect(yield* s.files.readFileString(present(photos[0]).path)).toBe(bytesOf("kept"));
      expect(yield* s.files.readDirectory(s.path.join(s.home, "receipts", restored.id))).toEqual([
        receipt,
      ]);
    }),
  );

  it.effect("hold one that undo brought back and nobody has looked at since", () =>
    Effect.gen(function* stillInTheTrash() {
      const photo = yield* attach("undone");
      yield* s.call("delete_receipt_photo", { book: "test", id: photo.id });
      yield* s.call("undo", { book: "test" });
      const trash = s.path.join(s.home, "receipts", "test", ".trash", receipt);
      yield* s.files.makeDirectory(trash, { recursive: true });
      if (yield* s.files.exists(photo.path)) {
        yield* s.files.rename(photo.path, s.path.join(trash, photo.fileName));
      }
      expect(yield* openOn(1)).toBeUndefined();
      expect(yield* pooled).toEqual([photo.fileName]);
    }),
  );

  it.effect("are copied too on a day the book did not change", () =>
    Effect.gen(function* unchanged() {
      const photo = yield* attach("photo");
      yield* openOn(1);
      yield* openOn(2);
      const before = yield* copies;
      yield* s.files.remove(backups("receipts"), { recursive: true });
      yield* openOn(3);
      yield* openOn(4);
      expect((yield* copies).length, "a day was equal to the latest").toBeLessThan(
        before.length + 2,
      );
      expect(yield* pooled).toEqual([photo.fileName]);
    }),
  );

  it.effect("that cannot be copied cost no copy of the book, are told and tried again", () =>
    Effect.gen(function* cannotBeCopied() {
      const refused = yield* attach("refused");
      const fine = yield* attach("fine");
      yield* s.files.chmod(refused.path, 0o000);
      const told = "Receipt photos that could not be copied to the backups: 1 (";
      expect(yield* openOn(1)).toContain(told);
      expect(yield* copies).toHaveLength(1);
      expect(yield* pooled).toEqual([fine.fileName]);
      expect(yield* openOn(1), "also when no copy is due").toContain(told);
      yield* s.files.chmod(refused.path, 0o600);
      expect(yield* openOn(1)).toBeUndefined();
      expect(yield* pooled).toEqual([refused.fileName, fine.fileName].toSorted());
      const names = yield* s.files.readDirectory(backups());
      expect(names.filter((name) => name.includes("partial"))).toEqual([]);
    }),
  );

  it.effect("whose files are gone are told, and do not stop a backup or a restore", () =>
    Effect.gen(function* filesAreGone() {
      const gone = yield* attach("gone");
      yield* attach("there");
      yield* s.files.remove(gone.path);
      const problem = yield* openOn(1);
      expect(problem).toContain("Receipt photos in no backup, because their files are gone: 1");
      expect(problem).toContain(gone.path);
      const { path } = present((yield* copies)[0]);
      const restored = yield* s.call("restore_book", { path });
      expect(restored.missingPhotos).toEqual([gone.id]);
      const { photos } = yield* s.call("get_receipt", { book: restored.id, id: receipt });
      expect(photos.map(({ exists }) => exists)).toEqual([false, true]);
    }),
  );

  it.effect("are no longer told as gone once the book does not name them", () =>
    Effect.gen(function* noLongerTold() {
      const gone = yield* attach("gone");
      yield* s.files.remove(gone.path);
      expect(yield* openOn(1)).toContain("their files are gone: 1");
      yield* s.call("delete_receipt_photo", { book: "test", id: gone.id });
      expect(yield* openOn(1)).toBeUndefined();
    }),
  );

  it.effect("are tried again on the next open when the backup was cut off after its copy", () =>
    Effect.gen(function* cutOff() {
      yield* openOn(1, "payee 1");
      const photo = yield* attach("photo");
      yield* s.files.chmod(photo.path, 0o000);
      const cannotBeRemoved = backups("2026-01-01T11-59-00.000Z-daily.sqlite");
      yield* s.files.makeDirectory(cannotBeRemoved);
      expect(yield* openOn(2), "the rotation stops it").toContain("The latest backup failed");
      yield* s.files.remove(cannotBeRemoved, { recursive: true });
      yield* s.files.chmod(photo.path, 0o600);
      expect(yield* copies).toHaveLength(2);
      expect(yield* pooled).toEqual([]);
      expect(yield* openOn(2)).toBeUndefined();
      expect(yield* copies, "no new copy was due").toHaveLength(2);
      expect(yield* pooled).toEqual([photo.fileName]);
    }),
  );

  it.effect("are copied only once", () =>
    Effect.gen(function* onlyOnce() {
      const photo = yield* attach("photo");
      yield* openOn(1, "payee 1");
      const file = backups("receipts", receipt, photo.fileName);
      yield* s.files.writeFileString(file, "marked");
      yield* openOn(2, "payee 2");
      expect(yield* copies).toHaveLength(2);
      expect(yield* s.files.readFileString(file)).toBe("marked");
    }),
  );

  it.effect("never stand in for another photo an older reeve gave the same name", () =>
    Effect.gen(function* sameName() {
      yield* attach("old");
      const rename = Effect.fnUntraced(function* renameLikeAnOlderReeve(content: string) {
        const [photo] = (yield* s.call("get_receipt", { book: "test", id: receipt })).photos;
        const client = new DatabaseSync(s.path.join(s.home, "books", "test.sqlite"));
        client.prepare("UPDATE receipt_photos SET file_name = '1-img.png'").run();
        client.close();
        const path = s.path.join(s.path.dirname(present(photo).path), "1-img.png");
        yield* s.files.writeFileString(path, bytesOf(content));
        return present(photo).id;
      });
      const old = yield* rename("old");
      yield* openOn(1, "payee 1");
      yield* s.files.remove(backups("receipts"), { recursive: true });
      yield* s.call("delete_receipt_photo", { book: "test", id: old });
      yield* attach("new");
      yield* rename("new");
      yield* openOn(2);
      const [newer, older] = yield* copies;
      const restoredNew = yield* s.call("restore_book", { path: present(newer).path });
      expect(restoredNew.missingPhotos).toEqual([]);
      const restoredOld = yield* s.call("restore_book", { path: present(older).path });
      expect(restoredOld.missingPhotos).toEqual([old]);
    }),
  );

  const loseThePhoto = Effect.gen(function* loseThePhoto() {
    const photo = yield* attach("photo");
    yield* openOn(1, "payee 1");
    yield* s.call("delete_receipt_photo", { book: "test", id: photo.id });
    yield* openOn(2, "payee 2");
    const copy = present((yield* copies).find(({ takenAt }) => takenAt.startsWith("2026-01-01")));
    return { photo, copy: copy.path };
  });

  it.effect("all stay while a copy cannot be read", () =>
    Effect.gen(function* cannotBeRead() {
      const { photo, copy } = yield* loseThePhoto;
      yield* s.files.writeFileString(copy, "scribbled over");
      yield* openOn(3, "payee 3");
      expect(yield* pooled).toEqual([photo.fileName]);
      yield* s.files.remove(copy);
      yield* openOn(4, "payee 4");
      expect(yield* pooled).toEqual([]);
    }),
  );

  it.effect("all stay while a copy is empty", () =>
    Effect.gen(function* emptyCopy() {
      const { photo, copy } = yield* loseThePhoto;
      yield* s.files.writeFileString(copy, "");
      yield* openOn(3, "payee 3");
      expect(yield* pooled).toEqual([photo.fileName]);
    }),
  );

  it.effect("stay for a copy a person renamed", () =>
    Effect.gen(function* renamedCopy() {
      const { photo, copy } = yield* loseThePhoto;
      yield* s.files.rename(copy, backups("keep-me.sqlite"));
      yield* openOn(3, "payee 3");
      expect(yield* pooled).toEqual([photo.fileName]);
      const restored = yield* s.call("restore_book", { path: backups("keep-me.sqlite") });
      expect(restored.missingPhotos).toEqual([]);
    }),
  );

  it.effect("all stay while the book is damaged", () =>
    Effect.gen(function* damaged() {
      const { photo, copy } = yield* loseThePhoto;
      yield* s.files.remove(copy);
      const client = new DatabaseSync(s.path.join(s.home, "books", "test.sqlite"));
      client.exec(
        "INSERT INTO transactions (id, date, created_at) VALUES ('lost-its-postings', 20260101, 0)",
      );
      client.close();
      expect(yield* openOn(3, "payee 3")).toContain("The book is damaged");
      expect(yield* pooled).toEqual([photo.fileName]);
    }),
  );
});
