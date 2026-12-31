import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Context, Effect, Fiber, Stream } from "effect";
import { Books } from "../src/books.ts";
import { scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const book = "test";

const ROWS = 400;

const lines = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => ({
    date: "2024-01-01",
    amount: -100 - from - index,
    payee: `Payee ${index % 7}`,
  }));

let s: Scratch;

let account: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    yield* s.call("create_book", { name: "Test" });
    account = (yield* s.call("create_account", { book, name: "Cash", type: "asset" })).id;
  }),
);

const importing = Effect.suspend(() =>
  Effect.gen(function* start() {
    const running = yield* Effect.forkChild(
      s.call("import_transactions", { book, account, rows: lines(ROWS) }),
    );
    yield* Effect.yieldNow;
    expect(running.pollUnsafe()).toBeUndefined();
    return running;
  }),
);

const after = Effect.fnUntraced(function* queue<A, E>(write: Effect.Effect<A, E>) {
  const waiting = yield* Effect.forkChild(Effect.result(write));
  yield* Effect.yieldNow;
  return waiting;
});

const count = Effect.suspend(() =>
  Effect.map(s.call("list_transactions", { book, limit: 5000 }), ({ rows }) => rows.length),
);

describe("a write that waited for a large import", () => {
  it.effect("finds the book deleted and does not bring it back", () =>
    Effect.gen(function* findsItDeleted() {
      const first = yield* importing;
      const deleted = yield* after(s.call("delete_book", { id: book }));
      const rows = lines(2);
      const failures = yield* Effect.all([
        Effect.forkChild(s.fails("import_transactions", { book, account, rows })),
        Effect.forkChild(s.fails("create_payee", { book, name: "Late" })),
        Effect.forkChild(s.fails("undo", { book })),
        Effect.forkChild(s.fails("delete_book", { id: book })),
      ]);
      expect((yield* Fiber.join(first)).added).toHaveLength(ROWS);
      expect((yield* Fiber.join(deleted))._tag).toBe("Success");
      for (const failed of failures) {
        expect((yield* Fiber.join(failed))._tag).toBe("BookNotFound");
      }
      expect(yield* s.files.exists(s.path.join(s.home, "books", "test.sqlite"))).toBe(false);
      expect((yield* s.call("create_book", { name: "Test" })).settings.name).toBe("Test");
    }),
  );

  it.effect("uses the file that replaced the book meanwhile", () =>
    Effect.gen(function* usesTheReplacement() {
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
      const path = s.path.join(folder, "backup.sqlite");
      yield* s.call("export_book", { book, path });
      const first = yield* importing;
      const second = yield* after(
        s.call("import_transactions", { book, account, rows: lines(3, 5000) }),
      );
      const payee = yield* after(s.call("create_payee", { book, name: "Late" }));
      yield* s.files.rename(path, s.path.join(s.home, "books", "test.sqlite"));
      yield* Fiber.join(first);
      expect((yield* Fiber.join(second))._tag).toBe("Success");
      expect((yield* Fiber.join(payee))._tag).toBe("Success");
      expect(yield* count).toBe(3);
      expect(yield* s.call("check_book", { id: book })).toMatchObject({ ok: true });
    }),
  );

  it.effect("runs in the order it was asked for", () =>
    Effect.gen(function* runsInOrder() {
      const first = yield* importing;
      const second = yield* after(
        s.call("import_transactions", { book, account, rows: lines(ROWS, 5000) }),
      );
      const undone = yield* after(s.call("undo", { book }));
      expect(yield* count).toBe(0);
      yield* Fiber.join(first);
      yield* Fiber.join(second);
      expect(yield* Fiber.join(undone)).toMatchObject({ success: { done: true } });
      expect(yield* count).toBe(ROWS);
    }),
  );
});

it.effect("a book can be backed up and restored during a large import, as it was before", () =>
  Effect.gen(function* backedUpMeanwhile() {
    const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
    const path = s.path.join(folder, "backup.sqlite");
    const first = yield* importing;
    yield* s.call("export_book", { book, path });
    const restored = yield* s.call("restore_book", { path, name: "Copy" });
    const { rows } = yield* s.call("list_transactions", { book: restored.id });
    expect(rows).toEqual([]);
    yield* Fiber.join(first);
    expect(yield* count).toBe(ROWS);
  }),
);

it.effect("a large import is announced when the one who asked is gone", () =>
  Effect.gen(function* announced() {
    const heard = yield* Context.get(s.books, Books).changes.pipe(
      Stream.take(1),
      Stream.runCollect,
      Effect.forkChild({ startImmediately: true }),
    );
    yield* Effect.yieldNow;
    const first = yield* importing;
    yield* Fiber.interrupt(first);
    yield* Effect.yieldNow;
    expect(heard.pollUnsafe()).toMatchObject({ value: [{ book }] });
  }),
);
