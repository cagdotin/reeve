import { Effect, Logger, Schema } from "effect";
import { TestClock } from "effect/testing";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { migrations } from "../src/db/migrations.gen.ts";
import { rowReader } from "../src/db/rows.ts";
import { damageTable, present, reopen, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";

const APPLIED = migrations.length - 1;

const Migrated = rowReader(Schema.Struct({ count: Schema.Finite }));

let s: Scratch;

let logged: string[];

const logs = Logger.layer([
  Logger.make(({ message }) => {
    logged.push(String(message));
  }),
]);

const inSql = <A>(file: string, use: (client: DatabaseSync) => A): A => {
  const client = new DatabaseSync(file);
  try {
    return use(client);
  } finally {
    client.close();
  }
};

const migrationsIn = (file: string) =>
  inSql(
    file,
    (client) => Migrated.one(client.prepare("SELECT count(*) AS count FROM __migrations")).count,
  );

const bookFile = (id: string) => s.path.join(s.home, "books", `${id}.sqlite`);

const again = Effect.suspend(() => reopen(s.home).pipe(Effect.provide(logs)));

const obstructBackups = Effect.suspend(() =>
  s.files.writeFileString(s.path.join(s.home, "backups"), "in the way"),
);

beforeEach(() =>
  Effect.gen(function* setUp() {
    logged = [];
    s = yield* scratch;
  }),
);

afterEach(() => {
  vi.useRealTimers();
});

describe("a book an older reeve wrote", () => {
  beforeEach(() =>
    Effect.gen(function* olderBook() {
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(
        bookFile("old"),
        APPLIED,
        "INSERT INTO accounts (id, name, type, on_budget, created_at) VALUES ('giro', 'Giro', 'asset', 1, 0)",
      );
    }),
  );

  it.effect("is copied before it is migrated, and the copy can be restored", () =>
    Effect.gen(function* isCopiedFirst() {
      expect((yield* s.call("list_accounts", { book: "old" })).map(({ id }) => id)).toEqual([
        "giro",
      ]);
      const { backups } = yield* s.call("check_book", { id: "old" });
      const copy = present(backups.find((backup) => backup.kind === "before-update"));
      expect(migrationsIn(copy.path)).toBe(APPLIED);
      expect(migrationsIn(bookFile("old"))).toBe(migrations.length);
      const restored = yield* s.call("restore_book", { path: copy.path, name: "Back" });
      expect((yield* s.call("list_accounts", { book: restored.id })).map(({ id }) => id)).toEqual([
        "giro",
      ]);
    }),
  );

  it.effect("is not migrated while no copy of it can be written", () =>
    Effect.gen(function* isNotMigratedWithoutACopy() {
      yield* obstructBackups;
      const { message } = yield* s.fails("list_accounts", { book: "old" });
      expect(message).toContain("could not copy it to");
      expect(message).toContain("Nothing in the book was changed");
      expect(migrationsIn(bookFile("old"))).toBe(APPLIED);
      yield* s.files.remove(s.path.join(s.home, "backups"));
      expect(yield* s.call("list_accounts", { book: "old" })).toHaveLength(1);
    }),
  );
});

describe("a book a newer reeve wrote", () => {
  it.effect("is refused with what to do, and is not written to", () =>
    Effect.gen(function* isRefused() {
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(
        bookFile("new"),
        migrations.length,
        "INSERT INTO __migrations VALUES ('29990101000000_from_the_future', 0)",
      );
      const before = yield* s.files.readFile(bookFile("new"));
      const { message } = yield* s.fails("list_accounts", { book: "new" });
      expect(message).toContain("29990101000000_from_the_future");
      expect(message).toContain("Update this reeve");
      expect(yield* s.files.readFile(bookFile("new"))).toEqual(before);
      expect((yield* s.call("list_books"))[0]?.problem).toContain("a newer reeve wrote this book");
    }),
  );
});

const atNoonOn = (day: number) => {
  vi.setSystemTime(Date.UTC(2026, 0, day, 12));
};

describe("the daily backup", () => {
  const daysBackedUp = Effect.gen(function* daysBackedUp() {
    const { backups } = yield* s.call("check_book", { id: "test" });
    return backups.map(({ takenAt }) => takenAt.slice(0, 10));
  });

  const openOn = Effect.fnUntraced(function* openOn(day: number, payee?: string) {
    atNoonOn(day);
    const opened = yield* reopen(s.home);
    yield* payee === undefined
      ? opened.call("list_payees", { book: "test" })
      : opened.call("create_payee", { book: "test", name: payee });
  }, Effect.scoped);

  beforeEach(() =>
    Effect.gen(function* aBook() {
      vi.useFakeTimers({ toFake: ["Date"] });
      atNoonOn(1);
      yield* s.call("create_book", { name: "Test" });
    }),
  );

  it.effect("is taken once a day, and the latest seven are kept", () =>
    Effect.gen(function* isTakenOnceADay() {
      yield* openOn(1, "first");
      yield* openOn(1, "same day");
      expect(yield* daysBackedUp).toEqual(["2026-01-01"]);
      for (let day = 2; day <= 9; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      expect(yield* daysBackedUp).toEqual([
        "2026-01-09",
        "2026-01-08",
        "2026-01-07",
        "2026-01-06",
        "2026-01-05",
        "2026-01-04",
        "2026-01-03",
      ]);
    }),
  );

  it.effect("of a book nobody changed does not push out an older state", () =>
    Effect.gen(function* keepsOlderStates() {
      yield* openOn(1, "first");
      yield* openOn(2);
      for (let day = 3; day <= 12; day += 1) {
        yield* openOn(day);
      }
      expect(
        yield* daysBackedUp,
        "the third differs from the second only in the undo counter an open moves",
      ).toEqual(["2026-01-03", "2026-01-02", "2026-01-01"]);
    }),
  );

  it.effect("leaves files alone that reeve did not name", () =>
    Effect.gen(function* leavesOthersAlone() {
      const mine = s.path.join(s.home, "backups", "test", "2020-01-01 mine.sqlite");
      yield* s.files.makeDirectory(s.path.dirname(mine), { recursive: true });
      yield* s.files.writeFileString(mine, "mine");
      for (let day = 1; day <= 9; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      expect(yield* s.files.readFileString(mine)).toBe("mine");
    }),
  );

  it.effect("that fails leaves the book working, and is logged and told", () =>
    Effect.gen(function* failsLoudly() {
      yield* obstructBackups;
      const opened = yield* again;
      yield* opened.call("create_payee", { book: "test", name: "Still works" });
      expect(logged.join("\n")).toContain("Could not back up the book test");
      const [listed] = yield* opened.call("list_books");
      expect(listed?.backupProblem).toBeTruthy();
      expect((yield* opened.call("check_book", { id: "test" })).backupProblem).toBe(
        listed?.backupProblem,
      );
    }),
  );

  it.effect("is taken while the book stays open", () =>
    Effect.gen(function* isTakenWhileOpen() {
      const running = yield* reopen(s.home);
      yield* running.call("create_book", { name: "Left open" });
      yield* TestClock.adjust("1 hour");
      const { backups } = yield* running.call("check_book", { id: "left-open" });
      expect(backups.map(({ kind }) => kind)).toEqual(["daily"]);
    }),
  );
});

describe("checking a book", () => {
  beforeEach(() =>
    Effect.gen(function* aBookWithATransaction() {
      yield* s.call("create_book", { name: "Test" });
      const { id: account } = yield* s.call("create_account", { name: "Checking" });
      yield* s.call("create_transaction", { account, date: "2026-01-02", amount: -100 });
    }),
  );

  const problems = again.pipe(
    Effect.flatMap((opened) => opened.call("check_book", { id: "test" })),
    Effect.map((check) => ({ ok: check.ok, problems: check.problems })),
  );

  it.effect("finds nothing wrong with a healthy book", () =>
    Effect.gen(function* healthy() {
      expect(yield* problems).toEqual({ ok: true, problems: [] });
    }),
  );

  it.effect("finds a transaction that lost its postings", () =>
    Effect.gen(function* lostPostings() {
      inSql(bookFile("test"), (client) => {
        client.exec("DELETE FROM postings");
      });
      expect(yield* problems).toEqual({
        ok: false,
        problems: ["Transactions whose postings are missing or do not sum to zero: 1"],
      });
    }),
  );

  it.effect("finds a row that names a missing one", () =>
    Effect.gen(function* missingRow() {
      inSql(bookFile("test"), (client) => {
        client.exec("PRAGMA foreign_keys = OFF; DELETE FROM accounts WHERE name = 'Checking'");
      });
      expect(yield* problems).toEqual({
        ok: false,
        problems: ['Rows of "postings" that name a missing row of "accounts": 1'],
      });
    }),
  );

  it.effect("finds a damaged page", () =>
    Effect.gen(function* damagedPage() {
      damageTable({ file: bookFile("test") }, "tags");
      expect((yield* problems).ok).toBe(false);
    }),
  );

  it.effect("answers for a file that is no book", () =>
    Effect.gen(function* noBook() {
      yield* s.files.writeFileString(bookFile("scribbled"), "scribbled over");
      expect(yield* s.call("check_book", { id: "scribbled" })).toMatchObject({
        ok: false,
        problems: ["The book cannot be read: file is not a database"],
      });
    }),
  );
});
