import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

let outside: string;

const tablesOf = (file: string) => {
  const client = new DatabaseSync(file);
  const tables = client.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  client.close();
  return tables.map((table) => table.name);
};

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    yield* s.call("create_book", { name: "Home" });
    outside = s.path.join(s.home, "other.sqlite");
    const client = new DatabaseSync(outside);
    client.exec("CREATE TABLE theirs (a)");
    client.close();
  }),
);

describe("a book id that leaves the books folder", () => {
  it.effect.each(["../other", "../books/home", "./home", "sub/../home", "", ".", "..", "home\0"])(
    "%j is no book, for every operation that takes one",
    (id) =>
      Effect.gen(function* refusesId() {
        for (const failing of [
          s.fails("list_accounts", { book: id }),
          s.fails("create_account", { book: id, name: "Checking" }),
          s.fails("set_default_book", { id }),
          s.fails("delete_book", { id }),
        ]) {
          expect((yield* failing)._tag).toBe("BookNotFound");
        }
        expect(tablesOf(outside)).toEqual(["theirs"]);
        expect((yield* s.call("list_books")).map((book) => book.id)).toEqual(["home"]);
      }),
  );

  it.effect("is not followed from config.json either", () =>
    Effect.gen(function* refusesConfiguredId() {
      yield* s.files.writeFileString(
        s.path.join(s.home, "config.json"),
        JSON.stringify({ defaultBook: "../other" }),
      );
      expect((yield* s.call("get_book", {})).id).toBe("home");
      expect(tablesOf(outside)).toEqual(["theirs"]);
    }),
  );
});

describe("a book whose file a person named", () => {
  it.effect.each(["My Budget", "Büdget 2026", "a.b", "..home"])("%j opens and lists", (id) =>
    Effect.gen(function* opensNamedFile() {
      const books = s.path.join(s.home, "books");
      yield* s.files.copyFile(
        s.path.join(books, "home.sqlite"),
        s.path.join(books, `${id}.sqlite`),
      );
      expect((yield* s.call("get_book", { book: id })).id).toBe(id);
      expect((yield* s.call("list_books")).map((book) => book.id)).toContain(id);
    }),
  );
});
