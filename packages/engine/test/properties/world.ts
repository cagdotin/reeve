import { DateTime, Effect, Schema } from "effect";
import { drizzle } from "drizzle-orm/node-sqlite";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";

import { scratch, present } from "../helpers.ts";
import type { OperationFailure } from "../helpers.ts";

export const NOW = DateTime.toEpochMillis(DateTime.makeUnsafe("2026-06-15T12:00:00Z"));

export const THIS_MONTH = "2026-06";

export const freezeOnlyDate = () => vi.useFakeTimers({ toFake: ["Date"], now: NOW });

export const thawClock = () => vi.useRealTimers();

const UNDO_BOOKKEEPING = ["undo_log", "undo_state"];

export const BEYOND_UNDO = ["seen_imports", "left_out_lines", "bank_connections", "bank_links"];

const REFUSALS = new Set(["InvalidRequest", "NotFound", "BookNotFound"]);

export const isRefusal = (error: OperationFailure) => REFUSALS.has(error._tag);

export type JsonRecord = Readonly<Record<string, Schema.Json>>;

export type Dump = Readonly<Record<string, string>>;

export type World = Effect.Success<typeof openWorld>;

export const openWorld = Effect.gen(function* openWorld() {
  let nextId = 0;
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      // oxlint-disable-next-line landmines/no-test-doubles -- newId draws from the global crypto inside a node:sqlite transaction, and a seed replays to the same database only when ids count up
      vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
        nextId += 1;
        return `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`;
      }),
    ),
    (ids) =>
      Effect.sync(() => {
        ids.mockRestore();
      }),
  );
  const home = yield* scratch;
  const { file, id: bookId } = yield* Effect.orDie(home.call("get_book"));
  const client = yield* Effect.acquireRelease(
    Effect.sync(() => new DatabaseSync(file, { readOnly: true })),
    (opened) =>
      Effect.sync(() => {
        opened.close();
      }),
  );
  const db = drizzle({ client });
  const tables = db
    .all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .map((row) => row.name);

  const rowsOf = (table: string) =>
    JSON.stringify(
      client.prepare(`SELECT rowid AS _rowid, * FROM "${table}" ORDER BY rowid`).all(),
    );

  return {
    call: home.call,
    run: home.run,
    db,
    dump: (): Dump =>
      Object.fromEntries(
        tables
          .filter((table) => !UNDO_BOOKKEEPING.includes(table))
          .map((table) => [table, rowsOf(table)]),
      ),
    bookkeeping: (): Dump =>
      Object.fromEntries(UNDO_BOOKKEEPING.map((table) => [table, rowsOf(table)])),
    fullDump: (): Dump => Object.fromEntries(tables.map((table) => [table, rowsOf(table)])),
    latestUndoStep: () =>
      present(
        db.all<{ id: number | null }>(
          "SELECT max(group_id) AS id FROM undo_log WHERE stack = 'undo'",
        )[0],
      ).id,
    succeedsWithoutRules: Effect.fnUntraced(function* succeedsWithoutRules(
      op: string,
      input: JsonRecord,
    ) {
      const other = yield* scratch;
      yield* Effect.orDie(other.files.makeDirectory(other.path.join(other.home, "books")));
      const copy = other.path.join(other.home, "books", `${bookId}.sqlite`);
      client.exec(`VACUUM INTO '${copy}'`);
      const editor = new DatabaseSync(copy);
      editor.exec("DELETE FROM rules WHERE id NOT IN (SELECT rule_id FROM schedules)");
      editor.close();
      return yield* other.run(op, { ...input, book: bookId }).pipe(
        Effect.as(true),
        Effect.catchIf(isRefusal, () => Effect.succeed(false)),
      );
    }, Effect.scoped),
  };
});

const onlyIn = (rows: string[], other: string[]) => {
  const seen = new Set(other);
  return rows.filter((row) => !seen.has(row));
};

const DumpedRows = Schema.fromJsonString(Schema.Array(Schema.Record(Schema.String, Schema.Json)));

export const dumpedRows = Schema.decodeUnknownSync(DumpedRows);

export const dumpDifference = (a: Dump, b: Dump): string | null => {
  const rows = (dump: Dump, table: string) =>
    dumpedRows(dump[table] ?? "[]").map((row) => JSON.stringify(row));
  const differences = Object.keys({ ...a, ...b })
    .filter((table) => a[table] !== b[table])
    .map((table) => {
      const [left, right] = [rows(a, table), rows(b, table)];
      return [
        `${table}:`,
        ...onlyIn(left, right).map((row) => `  - ${row}`),
        ...onlyIn(right, left).map((row) => `  + ${row}`),
      ].join("\n");
    });
  return differences.length === 0 ? null : differences.join("\n");
};
