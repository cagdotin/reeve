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
