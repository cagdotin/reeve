import { Effect, FileSystem, Path, Schema } from "effect";
import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { openDatabase, reverseLatest } from "../src/db/open.ts";
import { migrations } from "../src/db/migrations.gen.ts";
import { platform } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";

const OWNED = migrations.findIndex((each) => each.sql.includes("DROP COLUMN `report_id`"));

const definition = (type: string, settings: Schema.JsonObject = {}) =>
  JSON.stringify({ version: 1, type, settings, scope: { accounts: { mode: "budgeted" } } });

const config = (title: string | null) =>
  JSON.stringify({
    version: 1,
    title,
    presentation: {},
    scope: { accounts: { mode: "inherit" } },
  });

const report = (id: string, name: string, held: string) =>
  `INSERT INTO custom_reports (id, name, definition, created_at) VALUES ('${id}', '${name}', '${held}', 0);`;

interface Card {
  readonly type?: string;
  readonly title?: string | null;
  readonly meta?: Schema.JsonObject;
}

const widget = (
  id: string,
  reportId: string | null,
  { meta, title = null, type = "net-worth-card" }: Card = {},
) =>
  `INSERT INTO widgets (id, page_id, type, x, y, width, height, meta, report_id, config) VALUES
    ('${id}', 'page', '${type}', 0, 0, 6, 3, ${meta === undefined ? "NULL" : `'${JSON.stringify(meta)}'`},
     ${reportId === null ? "NULL" : `'${reportId}'`}, '${config(title)}');`;

const decodeWidgets = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({
      id: Schema.String,
      config: Schema.String,
      definition: Schema.NullOr(Schema.String),
    }),
  ),
);

const widgets = (client: DatabaseSync) =>
  decodeWidgets(client.prepare("SELECT id, config, definition FROM widgets ORDER BY id").all());

const decodeNames = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ name: Schema.String })));

const reportNames = (client: DatabaseSync) =>
  decodeNames(client.prepare("SELECT name FROM custom_reports ORDER BY name").all()).map(
    ({ name }) => name,
  );

let file: string;

const upgraded = (seed: string) => {
  writeOlderBook(
    file,
    OWNED,
    `INSERT OR IGNORE INTO undo_state (id, group_id, stack, active) VALUES (1, 1, 'undo', 0);
     INSERT INTO undo_log (group_id, stack, statement)
       VALUES (1, 'undo', 'UPDATE widgets SET report_id = NULL');
     INSERT INTO dashboard_pages (id, name) VALUES ('page', 'Home');
     ${seed}`,
  );
  return openDatabase(file);
};

beforeEach(() =>
  Effect.gen(function* setUp() {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    file = path.join(
      yield* files.makeTempDirectoryScoped({ prefix: "reeve-widgets-" }),
      "book.sqlite",
    );
  }).pipe(Effect.provide(platform), Effect.orDie),
);

describe("giving each widget its own report settings", () => {
  it("copies the linked report into every widget that showed it, under the name it showed", () => {
    const held = definition("net-worth", { interval: "Yearly" });
    const { client, close } = upgraded(
      report("r", "Family wealth", held) +
        widget("a", "r") +
        widget("b", "r", { title: "Mine" }) +
        widget("c", "r", { title: "" }),
    );
    expect(widgets(client)).toEqual([
      { id: "a", config: config("Family wealth"), definition: held },
      { id: "b", config: config("Mine"), definition: held },
      { id: "c", config: config("Family wealth"), definition: held },
    ]);
    expect(reportNames(client)).toEqual(["Family wealth"]);
    close();
  });

  it("keeps a definition it cannot read, and leaves a widget without a report alone", () => {
    const { client, close } = upgraded(
      report("r", "Net Worth", "{broken") + widget("a", "r") + widget("b", null),
    );
    expect(widgets(client)).toEqual([
      { id: "a", config: config("Net Worth"), definition: "{broken" },
      { id: "b", config: config(null), definition: null },
    ]);
    expect(reportNames(client)).toEqual(["Net Worth"]);
    close();
  });

  it("removes the reports that adding a widget saved, and none a person named", () => {
    const { client, close } = upgraded(
      report("auto", "Net Worth", definition("net-worth")) +
        report("again", "Net Worth (12)", definition("net-worth")) +
        report("today", "Spending", definition("spending")) +
        report("old", "Wealth (2)", definition("net-worth")) +
        report("named", "Net Worth (family)", definition("net-worth")) +
        report("other", "Spending (2)", definition("net-worth")) +
        report("mine", "Groceries", definition("custom")) +
        report("unused", "Cash Flow", definition("cash-flow")) +
        widget("a", "auto") +
        widget("b", "again") +
        widget("c", "today", { type: "spending-card" }) +
        widget("d", "old", { title: "Wealth", meta: { name: "Wealth" } }) +
        widget("e", "named") +
        widget("f", "other") +
        widget("g", "mine", { type: "custom-report", meta: { name: "Groceries" } }),
    );
    expect(reportNames(client)).toEqual([
      "Cash Flow",
      "Groceries",
      "Net Worth (family)",
      "Spending (2)",
    ]);
    expect(widgets(client).filter((each) => each.definition === null)).toEqual([]);
    close();
  });

  it("drops the undo history that names the old column", () => {
    const { client, close } = upgraded(widget("a", null));
    expect(reverseLatest(client, "undo")).toBe(false);
    close();
  });
});
