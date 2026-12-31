import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect, pipe } from "effect";
import { freezeOnlyDate, thawClock } from "./properties/world.ts";
import { scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const DAY = "2026-06-10";

const NUMBERS = Array.from({ length: 12 }, (_, index) => index + 1);

const NEWEST_FIRST = NUMBERS.toReversed().map(String);

let s: Scratch;

let account: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    freezeOnlyDate();
    s = yield* scratch;
    account = (yield* s.call("create_account", { name: "Checking" })).id;
  }),
);

afterEach(thawClock);

const register = (book = "~", on = account) => s.call("list_transactions", { book, account: on });

const notesOf = Effect.fnUntraced(function* notesOf(book?: string) {
  return (yield* register(book)).rows.map((row) => row.notes);
});

const writeAll = pipe(
  NUMBERS,
  Effect.forEach((number) =>
    s.call("create_transaction", { account, date: DAY, amount: number, notes: String(number) }),
  ),
);

describe("transactions written in the same millisecond", () => {
  it.effect("are listed newest first, with the balance after each", () =>
    Effect.gen(function* listed() {
      yield* writeAll;
      const { rows } = yield* register();
      expect(rows.map((row) => row.notes)).toEqual(NEWEST_FIRST);
      expect(rows.map((row) => row.balance)).toEqual(
        NUMBERS.toReversed().map((number) => (number * (number + 1)) / 2),
      );
      const pages = yield* Effect.forEach([0, 5, 10], (offset) =>
        s.call("list_transactions", { limit: 5, offset }),
      );
      expect(pages.flatMap((page) => page.rows).map((row) => row.notes)).toEqual(NEWEST_FIRST);
    }),
  );

  it.effect("keep their order through undo, redo, a backup and its restore", () =>
    Effect.gen(function* kept() {
      const written = yield* writeAll;
      const ids = written.filter((_, index) => index % 3 !== 1).map((each) => each.id);
      yield* s.call("delete_transactions", { ids });
      const left = yield* notesOf();
      yield* s.call("undo");
      expect(yield* notesOf()).toEqual(NEWEST_FIRST);
      yield* s.call("redo");
      expect(yield* notesOf()).toEqual(left);
      yield* s.call("undo");
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
      const path = s.path.join(folder, "backup.sqlite");
      yield* s.call("export_book", { path });
      const { id: restored } = yield* s.call("restore_book", { path, name: "Restored" });
      expect(yield* notesOf(restored)).toEqual(NEWEST_FIRST);
      const csv = yield* s.call("export_transactions", { account });
      expect(csv).toBe(yield* s.call("export_transactions", { book: restored }));
    }),
  );

  it.effect("keep a file's order within a day, its first row the oldest", () =>
    Effect.gen(function* imported() {
      yield* s.call("import_transactions", {
        account,
        rows: NUMBERS.map((number) => ({ date: DAY, amount: number, notes: String(number) })),
      });
      expect(yield* notesOf()).toEqual(NEWEST_FIRST);
    }),
  );

  it.effect("let a rule read the balance before the transaction it runs on", () =>
    Effect.gen(function* balanced() {
      const written = yield* writeAll;
      yield* s.call("apply_rules", {
        ids: written.map((each) => each.id),
        actions: [{ op: "set", field: "notes", value: "", template: "{{balance}}" }],
      });
      expect(yield* notesOf()).toEqual(
        NUMBERS.toReversed().map((number) => String((number * (number - 1)) / 2)),
      );
    }),
  );
});
