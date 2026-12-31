import { Effect, Logger } from "effect";
import { TestClock } from "effect/testing";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { DatabaseSync } from "node:sqlite";
import { syncDueBankAccounts } from "../src/bank/auto-sync.ts";
import { reopen, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

let logged: string[];

const logs = Logger.layer([
  Logger.make(({ message }) => {
    logged.push(String(message));
  }),
]);

const inSql = (file: string, sql: string) => {
  const client = new DatabaseSync(file);
  client.exec(sql);
  client.close();
};

beforeEach(() =>
  Effect.gen(function* setUp() {
    logged = [];
    s = yield* scratch;
    yield* s.call("create_book", { name: "Healthy" });
  }),
);

const addDamagedBook = Effect.suspend(() =>
  s.files.writeFileString(s.path.join(s.home, "books", "broken.sqlite"), "scribbled over"),
);

describe("one damaged book among others", () => {
  it.effect("is listed with its problem, and the others open", () =>
    Effect.gen(function* isListedWithItsProblem() {
      yield* addDamagedBook;
      const later = yield* reopen(s.home);
      expect(yield* later.call("list_books")).toMatchObject([
        { id: "broken", name: "broken", problem: "file is not a database" },
        { id: "healthy", name: "Healthy" },
      ]);
      expect((yield* later.call("list_categories", { book: "healthy" })).length).toBeGreaterThan(0);
      const failed = yield* later.fails("list_accounts", { book: "broken" });
      expect(failed.message).toBe("Could not open the book broken: file is not a database");
      yield* later.call("delete_book", { id: "broken" });
      expect((yield* later.call("list_books")).map(({ id }) => id)).toEqual(["healthy"]);
    }),
  );

  it.effect("is told as damaged when its file was emptied, and is not started afresh", () =>
    Effect.gen(function* isNotStartedAfresh() {
      const opened = yield* reopen(s.home);
      yield* opened.call("list_accounts", { book: "healthy" });
      const file = s.path.join(s.home, "books", "healthy.sqlite");
      yield* s.files.writeFileString(s.path.join(s.home, "books", "empty.sqlite"), "");
      yield* s.files.truncate(file);
      for (const running of [opened, yield* reopen(s.home)]) {
        for (const id of ["empty", "healthy"]) {
          const { ok, problems } = yield* running.call("check_book", { id });
          expect({ ok, problems }).toEqual({
            ok: false,
            problems: [expect.stringContaining("is damaged: it is empty (0 bytes)")],
          });
          const failed = yield* running.fails("list_accounts", { book: id });
          expect(failed.message).toContain("restore_book");
        }
      }
      expect(yield* s.files.readFile(file)).toHaveLength(0);
    }),
  );

  it.effect("is not made the default book", () =>
    Effect.gen(function* isNotMadeTheDefault() {
      yield* s.call("set_default_book", { id: "healthy" });
      yield* addDamagedBook;
      const later = yield* reopen(s.home);
      yield* later.fails("set_default_book", { id: "broken" });
      expect((yield* later.call("get_book")).id).toBe("healthy");
    }),
  );

  it.effect("does not stop the hourly run of the others' schedules, and is logged", () =>
    Effect.gen(function* doesNotStopTheHourlyRun() {
      const running = yield* reopen(s.home).pipe(Effect.provide(logs));
      const broken = yield* running.call("get_book");
      const { id: book, file } = yield* running.call("create_book", { name: "Opened later" });
      const { id: account } = yield* s.call("create_account", { book, name: "Checking" });
      const { id } = yield* s.call("create_schedule", {
        book,
        account,
        amount: -500,
        date: "2020-01-01",
        frequency: "monthly",
        postsTransaction: true,
      });
      const posted = running
        .call("list_transactions", { book })
        .pipe(Effect.map(({ total }) => total));
      inSql(file, `UPDATE schedules SET next_date = 20200101 WHERE id = '${id}'`);
      inSql(broken.file, "ALTER TABLE schedules RENAME TO lost");
      yield* TestClock.adjust("1 hour");
      expect(yield* posted).toBeGreaterThan(0);
      yield* TestClock.adjust("1 hour");
      expect(
        logged.filter((line) => line.includes("Could not run the schedules of healthy")),
        "logged each hour, so the run goes on",
      ).toHaveLength(2);
    }),
  );

  it.effect("does not stop the bank sync of the others, and is logged", () =>
    Effect.gen(function* doesNotStopTheBankSync() {
      yield* addDamagedBook;
      const later = yield* reopen(s.home);
      yield* syncDueBankAccounts().pipe(Effect.provide(later.books), Effect.provide(logs));
      expect(logged.join("\n")).toContain("Bank sync of the book broken failed");
    }),
  );
});
