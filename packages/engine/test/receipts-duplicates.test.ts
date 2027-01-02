import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { PhotoConverter } from "../src/receipts/photo-conversion.ts";
import { present, scratch } from "./helpers.ts";
import type { Overrides, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let checking: string;

const DAY = "2026-10-10";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

const OTHER_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
  }),
);

const add = (input: Overrides<"create_receipt", "date" | "payee" | "total"> = {}) =>
  s
    .call("create_receipt", { book, date: DAY, payee: "Grocer", total: 1200, ...input })
    .pipe(Effect.map(({ receipt }) => receipt));

const duplicatesOf = (id: string) =>
  s.call("get_receipt", { book, id }).pipe(Effect.map(({ duplicates }) => duplicates));

const paying = (amount: number, payee = "Somebody else", date = DAY) =>
  s
    .call("create_transaction", { book, account: checking, date, amount: -amount, payee })
    .pipe(Effect.map(({ id }) => id));

const link = (receipt: string, transaction: string, amount = 1200) =>
  s.call("link_receipt_payment", { book, receipt, transaction, amount });

const paidBy = (id: string) =>
  s
    .call("get_receipt", { book, id })
    .pipe(Effect.map(({ payments }) => payments.map(({ transactionId }) => transactionId)));

const photoOf = (receipt: string, bytes: Buffer = JPEG, fileName = "a.jpg") => ({
  book,
  receipt,
  content: bytes.toString("base64"),
  fileName,
});

const attach = (...photo: Parameters<typeof photoOf>) =>
  s.call("attach_receipt_photo", photoOf(...photo));

const photosOn = (receipt: string) =>
  s
    .call("get_receipt", { book, id: receipt })
    .pipe(Effect.map(({ photos }) => photos.map(({ id }) => id)));

describe("a receipt that may be another one", () => {
  it.effect("is added all the same, and each names the other wherever it is read", () =>
    Effect.gen(function* isAddedAllTheSame() {
      const first = yield* add();
      expect(first.duplicates).toEqual([]);
      const answer = yield* s.call("create_receipt", {
        book,
        date: DAY,
        payee: "Grocer",
        total: 1200,
      });
      expect(answer.created).toBe(true);
      expect(answer.receipt.duplicates).toEqual([first.id]);
      const [warning, ...others] = answer.receipt.warnings;
      expect(others).toEqual([]);
      expect(warning?.code).toBe("possible_duplicate");
      expect(warning?.message).toContain(first.id);
      expect(yield* duplicatesOf(first.id)).toEqual([answer.receipt.id]);
      const { receipts } = yield* s.call("list_receipts", { book });
      expect(receipts.map(({ id, duplicates }) => [id, duplicates])).toEqual([
        [answer.receipt.id, [first.id]],
        [first.id, [answer.receipt.id]],
      ]);
    }),
  );

  it.effect("is told from one of another day, total or store", () =>
    Effect.gen(function* isToldApart() {
      const first = yield* add();
      yield* add({ date: "2026-10-11" });
      yield* add({ total: 1201 });
      yield* add({ total: -1200 });
      yield* add({ payee: "Baker" });
      expect(yield* duplicatesOf(first.id)).toEqual([]);
    }),
  );

  it.effect("may lack the store, which says nothing against it", () =>
    Effect.gen(function* mayLackTheStore() {
      const grocer = yield* add();
      const baker = yield* add({ payee: "Baker" });
      const unknown = yield* add({ payee: null });
      expect(unknown.duplicates).toEqual([grocer.id, baker.id]);
      expect(yield* duplicatesOf(grocer.id)).toEqual([unknown.id]);
      expect(yield* duplicatesOf(baker.id)).toEqual([unknown.id]);
    }),
  );

  it.effect("is known by a similar store name, as printed or as its payee", () =>
    Effect.gen(function* isKnownByASimilarName() {
      const first = yield* add({ payee: "REWE Markt GmbH" });
      const copy = yield* add({ payee: "REWE" });
      expect(copy.duplicates).toEqual([first.id]);
      yield* s.call("update_receipt", { book, id: first.id, payee: "Corner shop" });
      expect(yield* duplicatesOf(first.id), "the printed name still says it").toEqual([copy.id]);
    }),
  );

  it.effect("is listed and counted by the check, and by no other receipt", () =>
    Effect.gen(function* isListedByTheCheck() {
      const first = yield* add();
      const second = yield* add();
      yield* add({ total: 900 });
      const { receipts } = yield* s.call("list_receipts", { book, check: "possible_duplicate" });
      expect(receipts.map(({ id }) => id)).toEqual([second.id, first.id]);
      const { attention } = yield* s.call("receipt_activity", { book });
      expect(attention.possibleDuplicates).toBe(2);
    }),
  );

  it.effect("is only warned about: both stay in item spending", () =>
    Effect.gen(function* isOnlyWarnedAbout() {
      const lines = [{ text: "Milk", lineTotal: 1200 }];
      yield* add({ lines });
      yield* add({ lines });
      const spending = yield* s.call("item_spending", { book, groupBy: "store" });
      expect(spending.total).toBe(2400);
    }),
  );

  it.effect("stops being one when it is deleted or corrected, and undo brings it back", () =>
    Effect.gen(function* stopsAndComesBack() {
      const first = yield* add();
      const second = yield* add();
      yield* s.call("delete_receipt", { book, id: second.id });
      expect(yield* duplicatesOf(first.id)).toEqual([]);
      yield* s.call("undo", { book });
      expect(yield* duplicatesOf(first.id)).toEqual([second.id]);
      yield* s.call("update_receipt", { book, id: second.id, total: 1300 });
      expect(yield* duplicatesOf(first.id)).toEqual([]);
      yield* s.call("undo", { book });
      expect(yield* duplicatesOf(first.id)).toEqual([second.id]);
    }),
  );
});

describe("two receipts with payments", () => {
  it.effect("are two purchases once a different transaction pays each", () =>
    Effect.gen(function* areTwoPurchases() {
      const first = yield* add();
      const second = yield* add();
      yield* link(first.id, yield* paying(1200));
      expect(yield* duplicatesOf(first.id), "only one is paid").toEqual([second.id]);
      expect(yield* duplicatesOf(second.id)).toEqual([first.id]);
      const transaction = yield* paying(1200);
      const settled = yield* link(second.id, transaction);
      expect(settled.duplicates).toEqual([]);
      expect(settled.warnings).toEqual([]);
      expect(yield* duplicatesOf(first.id)).toEqual([]);
      const { total } = yield* s.call("list_receipts", { book, check: "possible_duplicate" });
      expect(total).toBe(0);

      const third = yield* add();
      expect(third.duplicates, "a third copy may be either").toEqual([first.id, second.id]);
      yield* s.call("delete_receipt", { book, id: third.id });
      yield* s.call("unlink_receipt_payment", { book, receipt: second.id, transaction });
      expect(yield* duplicatesOf(first.id), "unlinked, it may be a copy again").toEqual([
        second.id,
      ]);
    }),
  );

  it.effect("are two purchases when one transaction pays both in full", () =>
    Effect.gen(function* areTwoOnOneTransaction() {
      const first = yield* add();
      const second = yield* add();
      const shared = yield* paying(2400);
      yield* link(first.id, shared);
      yield* link(second.id, shared, 1100);
      expect(yield* duplicatesOf(first.id), "the second is paid in part").toEqual([second.id]);
      yield* link(second.id, shared);
      expect(yield* duplicatesOf(first.id)).toEqual([]);
      expect(yield* duplicatesOf(second.id)).toEqual([]);
    }),
  );

  it.effect("may be one again when a merge leaves both claiming one payment", () =>
    Effect.gen(function* mayBeOneAfterAMerge() {
      const first = yield* add();
      const second = yield* add();
      const keep = yield* paying(1200);
      const drop = yield* paying(1200);
      yield* link(first.id, keep);
      yield* link(second.id, drop);
      expect(yield* duplicatesOf(first.id)).toEqual([]);
      yield* s.call("merge_transactions", { book, keep, drop });
      expect(yield* duplicatesOf(first.id)).toEqual([second.id]);
    }),
  );
});

describe("a copy added with a wrong day, linked by reeve and then corrected", () => {
  const WRONG_DAY = "2026-10-20";

  const correctedCopy = Effect.fnUntraced(function* correctedCopy() {
    const first = yield* add();
    const own = yield* paying(1200, "Grocer");
    const copy = yield* add({ date: WRONG_DAY });
    const other = yield* paying(1200, "Grocer", WRONG_DAY);
    expect(yield* paidBy(first.id)).toEqual([own]);
    expect(yield* paidBy(copy.id)).toEqual([other]);
    expect(yield* duplicatesOf(copy.id)).toEqual([]);
    yield* s.call("update_receipt", { book, id: copy.id, date: DAY });
    return { first: first.id, own, copy: copy.id, other };
  });

  it.effect("may be the first one, and both keep their payments", () =>
    Effect.gen(function* mayBeTheFirst() {
      const { copy, first, other, own } = yield* correctedCopy();
      expect(yield* duplicatesOf(copy)).toEqual([first]);
      expect(yield* duplicatesOf(first)).toEqual([copy]);
      expect(yield* paidBy(first)).toEqual([own]);
      expect(yield* paidBy(copy)).toEqual([other]);
      yield* s.call("undo", { book });
      expect(yield* duplicatesOf(copy)).toEqual([]);
      yield* s.call("redo", { book });
      expect(yield* duplicatesOf(copy)).toEqual([first]);
    }),
  );

  it.effect("is another purchase once a person confirms the payment of either", () =>
    Effect.gen(function* isAnotherPurchase() {
      const { copy, first, other, own } = yield* correctedCopy();
      expect((yield* link(copy, other)).duplicates).toEqual([]);
      expect(yield* duplicatesOf(first)).toEqual([]);
      yield* s.call("undo", { book });
      expect(yield* duplicatesOf(first)).toEqual([copy]);
      expect((yield* link(first, own)).duplicates).toEqual([]);
      expect(yield* duplicatesOf(copy)).toEqual([]);
    }),
  );
});

describe("a transaction that would surely pay a possible duplicate", () => {
  const NEXT_DAY = "2026-10-11";

  const expectLeftToPerson = Effect.fnUntraced(function* expectLeftToPerson(
    copy: string,
    first: string,
    transaction: string,
  ) {
    expect(yield* paidBy(copy)).toEqual([]);
    expect(yield* duplicatesOf(copy)).toEqual([first]);
    const matches = yield* s.call("auto_match_receipts", { book });
    expect(matches.linked).toEqual([]);
    expect(matches.ambiguous).toEqual([{ receiptId: copy, transactionIds: [transaction] }]);
    const [offered] = yield* s.call("suggest_receipt_matches", { book, id: copy });
    expect(offered).toMatchObject({ transactionId: transaction, sure: false });
    expect(present(offered).reasons).toContain("the receipt may be a duplicate");
    expect((yield* link(copy, transaction)).duplicates, "a person's link settles it").toEqual([]);
  });

  it.effect("is left alone when it arrives after the copy", () =>
    Effect.gen(function* arrivesAfter() {
      const first = yield* add();
      const own = yield* paying(1200, "Grocer");
      expect(yield* paidBy(first.id)).toEqual([own]);
      const copy = yield* add();
      const other = yield* paying(1200, "Grocer", NEXT_DAY);
      yield* expectLeftToPerson(copy.id, first.id, other);
    }),
  );

  it.effect("is left alone when it was there before the copy", () =>
    Effect.gen(function* wasThereBefore() {
      const first = yield* add();
      yield* paying(1200, "Grocer");
      const other = yield* paying(1200, "Grocer", NEXT_DAY);
      const copy = yield* add();
      expect(copy.duplicates).toEqual([first.id]);
      yield* expectLeftToPerson(copy.id, first.id, other);
    }),
  );

  it.effect("is not given to another receipt instead, which it would pay as well", () =>
    Effect.gen(function* isNotGivenToAnother() {
      yield* add();
      yield* add();
      const nextDay = yield* add({ date: NEXT_DAY });
      yield* paying(1200, "Grocer");
      expect(yield* paidBy(nextDay.id)).toEqual([]);
    }),
  );

  it.effect("pays the copy when it is named as the receipt is created", () =>
    Effect.gen(function* isNamed() {
      const first = yield* add();
      yield* paying(1200, "Grocer");
      const other = yield* paying(1200, "Grocer", NEXT_DAY);
      const copy = yield* add({ payments: [{ transactionId: other }] });
      expect(copy.duplicates).toEqual([]);
      expect(yield* duplicatesOf(first.id)).toEqual([]);
    }),
  );
});

describe("attaching a file again", () => {
  it.effect("to the same receipt changes nothing and answers with its photo", () =>
    Effect.gen(function* changesNothing() {
      const { id } = yield* add();
      const photo = yield* attach(id);
      expect(yield* attach(id, JPEG, "another name.jpg")).toEqual(photo);
      expect(yield* photosOn(id)).toEqual([photo.id]);
      yield* s.call("undo", { book });
      expect(yield* photosOn(id), "the second attach left no step of its own").toEqual([]);
    }),
  );

  it.effect("knows a converted file by what was uploaded", () =>
    Effect.gen(function* knowsAConvertedFile() {
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-converter-" });
      const program = s.path.join(folder, "convert");
      yield* s.files.writeFileString(
        program,
        `#!/bin/sh\nprintf '\\377\\330\\377' > "$6"; printf '%s\\377\\331' "$6" >> "$6"\n`,
        { mode: 0o755 },
      );
      const heic = Buffer.from(
        yield* s.files.readFile(s.path.join(import.meta.dirname, "fixtures", "turned-right.heic")),
      );
      const converting = Effect.provideService(PhotoConverter, { program, timeoutMs: 30_000 });
      const first = yield* add();
      const second = yield* add();
      const photo = yield* attach(first.id, heic, "a.heic").pipe(converting);
      expect(
        yield* attach(first.id, heic, "a.heic").pipe(converting),
        "converting gives other bytes each time",
      ).toEqual(photo);
      const problem = yield* s
        .fails("attach_receipt_photo", photoOf(second.id, heic, "a.heic"))
        .pipe(converting);
      expect(problem.message).toContain(first.id);
    }),
  );

  it.effect("is refused on a receipt of the same day and total, whatever its store", () =>
    Effect.gen(function* isRefused() {
      const first = yield* add();
      const second = yield* add({ payee: "Grocer GmbH" });
      yield* attach(first.id);
      const problem = yield* s.fails("attach_receipt_photo", photoOf(second.id));
      expect(problem._tag).toBe("InvalidRequest");
      expect(problem.message).toContain(`already on receipt ${first.id}`);
      expect(problem.message).toContain(`delete this receipt (${second.id})`);
      expect(problem.message).toContain("link each to its own transaction, then attach the photo");
      expect(problem).toHaveProperty(
        "userMessage",
        "a.jpg is already on another receipt with the same day and total: Grocer, 10/10/2026, 12.00. If they are the same purchase, delete this receipt. If they are two purchases, link each to its own transaction, or confirm the link reeve made, then attach the photo",
      );
      expect(yield* photosOn(second.id)).toEqual([]);
      expect((yield* attach(second.id, OTHER_JPEG)).receiptId, "another photo is fine").toBe(
        second.id,
      );
    }),
  );

  it.effect("is named to a person without a store it does not have, in the book's formats", () =>
    Effect.gen(function* namesWithout() {
      yield* s.call("update_book", { book, dateFormat: "dd.MM.yyyy" });
      const first = yield* add({ payee: null });
      const second = yield* add();
      yield* attach(first.id);
      const problem = yield* s.fails("attach_receipt_photo", photoOf(second.id));
      expect(problem).toHaveProperty(
        "userMessage",
        expect.stringContaining("the same day and total: 10.10.2026, 12.00. If"),
      );
    }),
  );

  it.effect("is named to a person by its printed store when it has no payee", () =>
    Effect.gen(function* namesPrinted() {
      const first = yield* add({ payee: null, printedStore: "GROCER GMBH" });
      const second = yield* add();
      yield* attach(first.id);
      const problem = yield* s.fails("attach_receipt_photo", photoOf(second.id));
      expect(problem).toHaveProperty(
        "userMessage",
        expect.stringContaining("the same day and total: GROCER GMBH, 10/10/2026, 12.00. If"),
      );
    }),
  );

  it.effect("is allowed on both once they are known to be two purchases", () =>
    Effect.gen(function* isAllowedOnBoth() {
      const first = yield* add();
      const second = yield* add();
      yield* attach(first.id);
      yield* link(first.id, yield* paying(1200));
      yield* s.fails("attach_receipt_photo", photoOf(second.id));
      yield* link(second.id, yield* paying(1200));
      expect((yield* attach(second.id)).receiptId).toBe(second.id);
    }),
  );

  it.effect("puts one photo of two receipts on both when their day or total differs", () =>
    Effect.gen(function* putsOnePhotoOnBoth() {
      const ids = [
        (yield* add()).id,
        (yield* add({ total: 900 })).id,
        (yield* add({ date: "2026-10-11" })).id,
      ];
      for (const id of ids) {
        expect((yield* attach(id)).receiptId).toBe(id);
      }
    }),
  );

  it.effect("does not count a photo that was deleted, alone or with its receipt", () =>
    Effect.gen(function* doesNotCountDeleted() {
      const first = yield* add();
      const second = yield* add();
      const gone = yield* attach(first.id);
      yield* s.call("delete_receipt_photo", { book, id: gone.id });
      const back = yield* attach(first.id);
      expect(back.id).not.toBe(gone.id);
      yield* s.call("delete_receipt", { book, id: first.id });
      expect((yield* attach(second.id)).receiptId).toBe(second.id);
    }),
  );

  it.effect("repairs a receipt whose file is gone from the folder", () =>
    Effect.gen(function* repairs() {
      const { id } = yield* add();
      const lost = yield* attach(id);
      yield* s.files.remove(lost.path);
      const again = yield* attach(id);
      expect(again).toMatchObject({ exists: true });
      expect(again.id).not.toBe(lost.id);
    }),
  );
});
