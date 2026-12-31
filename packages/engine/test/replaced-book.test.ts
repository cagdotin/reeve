import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { reopen, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

const payees = (each: Scratch, book: string) =>
  each.call("list_payees", { book }).pipe(Effect.map((found) => found.map(({ name }) => name)));

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    yield* s.call("create_book", { name: "Test" });
    yield* s.call("create_payee", { book: "test", name: "Before" });
  }),
);

describe("a book another process deleted", () => {
  it.effect("and created again is opened anew, and both processes see every write", () =>
    Effect.gen(function* isOpenedAnew() {
      const other = yield* reopen(s.home);
      yield* other.call("delete_book", { id: "test" });
      yield* other.call("create_book", { name: "Test" });
      yield* other.call("create_payee", { book: "test", name: "From the other" });
      yield* s.call("create_payee", { book: "test", name: "From the first" });
      const both = ["From the first", "From the other"];
      expect((yield* payees(s, "test")).toSorted()).toEqual(both);
      expect((yield* payees(other, "test")).toSorted()).toEqual(both);
      const later = yield* reopen(s.home);
      expect((yield* payees(later, "test")).toSorted()).toEqual(both);
      expect(yield* later.call("check_book", { id: "test" })).toMatchObject({ ok: true });
    }),
  );

  it.effect("is not brought back or backed up by the hourly run", () =>
    Effect.gen(function* staysDeleted() {
      const running = yield* reopen(s.home);
      const { id } = yield* running.call("create_book", { name: "Short lived" });
      yield* s.call("delete_book", { id });
      yield* TestClock.adjust("1 hour");
      expect((yield* running.call("list_books")).map((book) => book.id)).toEqual(["test"]);
      expect(yield* s.files.exists(s.path.join(s.home, "backups", id))).toBe(false);
    }),
  );
});

describe("a book whose file was replaced by a backup while it was open", () => {
  const names = Effect.suspend(() => s.files.readDirectory(s.path.join(s.home, "books")));

  const setAside = names.pipe(
    Effect.map((found) => found.filter((name) => name.startsWith("test.sqlite-wal.replaced-"))),
  );

  const addPayees = Effect.fnUntraced(function* addPayees(to: Scratch, count: number) {
    for (let n = 0; n < count; n += 1) {
      yield* to.call("create_payee", { book: "test", name: `After ${n}` });
    }
  });

  const replaceWithBackup = Effect.fnUntraced(function* replaceWithBackup(open: Scratch) {
    const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
    const { path } = yield* open.call("export_book", {
      book: "test",
      path: s.path.join(folder, "backup.sqlite"),
    });
    yield* addPayees(open, 30);
    yield* s.files.rename(path, s.path.join(s.home, "books", "test.sqlite"));
  });

  const expectTheBackup = Effect.fnUntraced(function* expectTheBackup(open: Scratch) {
    expect(yield* payees(open, "test")).toEqual(["Before"]);
    expect(yield* open.call("check_book", { id: "test" })).toMatchObject({ ok: true });
  });

  it.effect("holds what the backup holds, in the process that had it open", () =>
    Effect.gen(function* inTheSameProcess() {
      yield* replaceWithBackup(s);
      yield* expectTheBackup(s);
      expect(yield* setAside).toHaveLength(1);
      yield* s.call("create_payee", { book: "test", name: "Later" });
      expect(yield* payees(yield* reopen(s.home), "test")).toEqual(["Before", "Later"]);
    }),
  );

  it.effect("holds what the backup holds, when another process opens it first", () =>
    Effect.gen(function* inAnotherProcess() {
      yield* replaceWithBackup(s);
      const other = yield* reopen(s.home);
      yield* expectTheBackup(other);
      yield* other.call("create_payee", { book: "test", name: "Later" });
      expect(yield* payees(s, "test")).toEqual(["Before", "Later"]);
      expect(yield* setAside).toHaveLength(1);
    }),
  );

  it.effect("holds what the backup holds after a restart", () =>
    Effect.gen(function* afterARestart() {
      yield* s.call("delete_book", { id: "test" });
      yield* Effect.scoped(
        Effect.gen(function* firstRun() {
          const first = yield* reopen(s.home);
          yield* first.call("create_book", { name: "Test" });
          yield* first.call("create_payee", { book: "test", name: "Before" });
          yield* replaceWithBackup(first);
        }),
      );
      yield* expectTheBackup(yield* reopen(s.home));
      expect(yield* setAside).toHaveLength(1);
    }),
  );

  it.effect("keeps the journal that belongs to the book after a crash", () =>
    Effect.gen(function* keepsItsOwnJournal() {
      yield* addPayees(s, 3);
      const crashed = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-crashed-" });
      const moved = s.path.join(crashed, "moved");
      const copied = s.path.join(crashed, "copied");
      yield* s.files.copy(s.home, copied);
      yield* s.files.rename(s.home, moved);
      for (const home of [moved, copied]) {
        expect(yield* payees(yield* reopen(home), "test")).toHaveLength(4);
        const left = yield* s.files.readDirectory(s.path.join(home, "books"));
        expect(left.filter((name) => name.includes("replaced"))).toEqual([]);
      }
    }),
  );
});

describe("a new book beside the journal of one deleted by hand", () => {
  it.effect("starts empty, and the journal is kept aside", () =>
    Effect.gen(function* startsEmpty() {
      const books = s.path.join(s.home, "books");
      const wal = s.path.join(books, "test.sqlite-wal");
      const stale = yield* s.files.readFile(wal);
      yield* s.call("delete_book", { id: "test" });
      yield* s.files.writeFile(wal, stale);
      yield* s.call("create_book", { name: "Test" });
      expect(yield* payees(s, "test")).toEqual([]);
      const names = yield* s.files.readDirectory(books);
      const [aside, ...others] = names.filter((name) => name.includes("replaced"));
      expect(others).toEqual([]);
      expect(yield* s.files.readFile(s.path.join(books, aside ?? ""))).toEqual(stale);
      expect(names.filter((name) => name.endsWith(".new"))).toEqual([]);
    }),
  );
});
