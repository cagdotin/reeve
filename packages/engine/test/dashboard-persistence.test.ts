import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { migrations } from "../src/db/migrations.gen.ts";
import { openDatabase } from "../src/db/open.ts";
import { reopen, scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const config = (): NonNullable<BookInput<"add_widget">["config"]> => ({
  version: 1,
  title: null,
  presentation: {},
  scope: { accounts: { mode: "inherit" } },
});

const definition = (): BookInput<"create_saved_report">["definition"] => ({
  version: 1,
  type: "net-worth",
  settings: { mode: "stacked" },
  scope: { accounts: { mode: "all" } },
});

const create = Effect.fnUntraced(function* create() {
  const book = yield* s.call("create_book", { name: "Test", empty: true });
  const [page] = yield* s.call("list_dashboard_pages", { book: book.id });
  return { book: book.id, page: present(page) };
});

const report = (book: string, name = "Savings") =>
  s.call("create_saved_report", { book, name, definition: definition() });

const add = (book: string, pageId: string, reportId: string) =>
  s.call("add_widget", {
    book,
    pageId,
    type: "net-worth-card",
    reportId,
    config: config(),
  });

const pages = (book: string) => s.call("list_dashboard_pages", { book });

const reopened = (book: string) =>
  Effect.scoped(
    Effect.flatMap(reopen(s.home), (again) => again.call("list_dashboard_pages", { book })),
  );

const oldMeta = '{ "name": "Legacy", "mode": "stacked", "future": {"x":1} }';

const oldDefinition = '{ "groupBy": "Payee", "future": true }';

const olderBook = Effect.fnUntraced(function* olderBook() {
  yield* Effect.orDie(s.files.makeDirectory(s.path.join(s.home, "books"), { recursive: true }));
  const file = s.path.join(s.home, "books", "old.sqlite");
  const db = new DatabaseSync(file);
  const boundary = migrations.findIndex((m) => m.sql.includes("ADD `legacy_definition`"));
  expect(boundary).toBeGreaterThan(0);
  db.exec("CREATE TABLE __migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  for (const migration of migrations.slice(0, boundary)) {
    for (const statement of migration.sql.split("--> statement-breakpoint")) {
      if (statement.trim()) {
        db.exec(statement);
      }
    }
    db.prepare("INSERT INTO __migrations VALUES (?, 0)").run(migration.name);
  }

  db.exec(`
    INSERT INTO settings VALUES ('name', '"Old book"');
    INSERT INTO dashboard_pages (id, name, sort_order) VALUES ('main', 'Main', 4);
    INSERT INTO accounts (id, name, type, on_budget, created_at) VALUES ('cash', 'Cash', 'asset', 1, 0), ('opening', 'Opening', 'equity', 0, 0);
    INSERT INTO transactions (id, date, created_at) VALUES ('tx', 20260101, 0);
    INSERT INTO postings (id, transaction_id, account_id, amount, sort_order) VALUES ('a', 'tx', 'cash', 12345, 0), ('b', 'tx', 'opening', -12345, 1);
    INSERT INTO products (id, name, created_at) VALUES ('frozen-product', 'Milk', 0);
    INSERT INTO undo_state (id, group_id, stack, active) VALUES (1, 1, 'undo', 0);
    INSERT INTO undo_log (group_id, stack, statement) VALUES (1, 'undo', 'DELETE FROM widgets'), (2, 'redo', 'DELETE FROM postings');
  `);
  db.prepare(
    "INSERT INTO custom_reports (id, name, definition, created_at) VALUES ('custom', 'Custom', ?, 9)",
  ).run(oldDefinition);
  const insert = db.prepare(
    "INSERT INTO widgets (id, page_id, type, x, y, width, height, meta) VALUES (?, 'main', ?, 0, ?, 4, 2, ?)",
  );
  insert.run("w1", "net-worth-card", 0, oldMeta);
  insert.run("w2", "net-worth-card", 2, oldMeta);
  insert.run("linked", "custom-report", 4, '{"id":"custom","name":"Short","future":42}');
  insert.run("missing", "custom-report", 6, '{"id":"absent"}');
  insert.run("malformed", "net-worth-card", 8, "not json");
  insert.run(
    "frozen",
    "spending-card",
    10,
    '{"reportType":"item-spending","name":"Private purchase widget"}',
  );
  db.close();
  return file;
});

const inspect = (file: string, sql: string) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
};

describe("dashboard persistence", () => {
  it.effect(
    "shows scoped definitions and fixed placements, and refuses scope where a report has none",
    () =>
      Effect.gen(function* showsScopedDefinitionsAndFixedPlacements() {
        const { book, page } = yield* create();
        const account = yield* s.call("create_account", { book, name: "Checking" });
        const saved = yield* s.call("create_saved_report", {
          book,
          name: "Scoped",
          definition: {
            ...definition(),
            scope: { accounts: { mode: "selected", ids: [account.id] } },
          },
        });
        expect((yield* add(book, page.id, saved.id)).availability).toBe("available");
        const all = yield* report(book);
        const fixed = yield* s.call("add_widget", {
          book,
          pageId: page.id,
          type: "net-worth-card",
          reportId: all.id,
          config: {
            ...config(),
            scope: { accounts: { mode: "fixed", value: { mode: "selected", ids: [account.id] } } },
          },
        });
        expect(fixed.availability).toBe("available");
        expect(
          (yield* s.fails("create_saved_report", {
            book,
            name: "Invalid plan",
            definition: {
              version: 1,
              type: "monte-carlo",
              settings: {},
              scope: { accounts: { mode: "budgeted" } },
            },
          }))._tag,
        ).toBe("InvalidRequest");
      }),
  );

  it.effect(
    "validates nested persisted condition operands and retains the existing closed amount range",
    () =>
      Effect.gen(function* validatesNestedPersistedConditionOperandsAnd() {
        const { book } = yield* create();
        const valid = yield* s.call("create_saved_report", {
          book,
          name: "Range",
          definition: {
            version: 1,
            type: "net-worth",
            scope: { accounts: { mode: "all" } },
            settings: {
              conditions: [{ field: "amount", op: "isbetween", value: { num1: -100, num2: 100 } }],
            },
          },
        });
        expect(valid.definition.settings).toMatchObject({
          conditions: [{ value: { num1: -100, num2: 100 } }],
        });
        for (const settings of [
          { conditions: [{ field: "payee", op: "is", value: { extra: true } }] },
          { conditions: [{ field: "amount", op: "is", value: 1.5 }] },
          { conditions: [{ field: "cleared", op: "is", value: "yes" }] },
          { conditions: [{ field: "date", op: "is", value: "2026-02-30" }] },
          {
            conditions: [
              { field: "amount", op: "isbetween", value: { num1: 1, num2: 2, extra: true } },
            ],
          },
        ]) {
          expect(
            (yield* s.fails("create_saved_report", {
              book,
              name: "Invalid",
              definition: { ...definition(), settings },
            }))._tag,
          ).toBe("InvalidRequest");
        }

        expect(
          (yield* s.fails("create_saved_report", {
            book,
            name: "Invalid formula",
            definition: {
              version: 1,
              type: "formula",
              scope: { accounts: { mode: "all" } },
              settings: {
                queries: {
                  q: { conditions: [{ field: "notes", op: "is", value: { extra: true } }] },
                },
              },
            },
          }))._tag,
        ).toBe("InvalidRequest");
        yield* report(book, " Savings ");
        expect(
          (yield* s.fails("create_saved_report", {
            book,
            name: "Savings",
            definition: definition(),
          }))._tag,
        ).toBe("InvalidRequest");
      }),
  );

  it.effect(
    "returns unavailable descriptors without exposing frozen reports and protects reserved page hosts",
    () =>
      Effect.gen(function* returnsUnavailableDescriptorsWithoutExposingFrozen() {
        const file = yield* olderBook();
        const db = new DatabaseSync(file);
        db.prepare(
          "INSERT INTO custom_reports (id, name, definition, created_at) VALUES (?, ?, ?, 0)",
        ).run("future", "Future", '{"version":2,"type":"net-worth","private":"retained"}');
        db.prepare(
          "INSERT INTO custom_reports (id, name, definition, created_at) VALUES (?, ?, ?, 0)",
        ).run("broken", "Broken", "not json");
        db.prepare(
          "INSERT INTO custom_reports (id, name, definition, created_at) VALUES (?, ?, ?, 0)",
        ).run("purchase", "Hidden purchase", '{"type":"item-spending"}');
        db.prepare(
          "INSERT INTO widgets (id, page_id, type, x, y, width, height, meta) VALUES ('unknown', 'main', 'future-card', 0, 12, 4, 2, '{}')",
        ).run();
        db.close();
        const upgraded = yield* pages("old");
        expect(yield* s.call("get_saved_report", { book: "old", id: "future" })).toEqual({
          id: "future",
          name: "Future",
          createdAt: 0,
          availability: "unsupported",
        });
        expect(yield* s.call("get_saved_report", { book: "old", id: "broken" })).toMatchObject({
          availability: "invalid-config",
        });
        expect((yield* s.fails("get_saved_report", { book: "old", id: "purchase" }))._tag).toBe(
          "NotFound",
        );
        const copied = yield* s.call("copy_widget", {
          book: "old",
          id: "unknown",
          pageId: present(upgraded[1]).id,
        });
        expect(copied).toMatchObject({ type: "future-card", availability: "unsupported" });
        const hostDb = new DatabaseSync(file);
        hostDb
          .prepare(
            "INSERT INTO dashboard_pages (id, name, sort_order, host) VALUES ('host', 'Transactions', 0, 'transactions')",
          )
          .run();
        hostDb.close();
        for (const name of [
          "set_default_dashboard",
          "delete_dashboard_page",
          "reset_dashboard_page",
        ]) {
          expect((yield* s.fails(name, { book: "old", id: "host" }))._tag).toBe("InvalidRequest");
        }
        expect((yield* pages("old")).some((page) => page.id === "host")).toBe(false);
        yield* s.call("delete_saved_report", { book: "old", id: "broken" });
        yield* s.call("undo", { book: "old" });
        expect(yield* s.call("get_saved_report", { book: "old", id: "broken" })).toMatchObject({
          availability: "invalid-config",
        });
      }),
  );

  it.effect(
    "initializes Today once, lists without writes, and does not recreate a renamed or deleted Today",
    () =>
      Effect.gen(function* initializesTodayOnceListsWithoutWrites() {
        const { book, page } = yield* create();
        expect(page).toMatchObject({ name: "Today", isDefault: true });
        expect(page.widgets.map((w) => w.type)).toEqual([
          "home-insight",
          "category-pace",
          "account-balances",
          "spending-card",
          "upcoming-transactions",
          "recent-transactions",
        ]);
        expect(yield* s.call("undo", { book })).toMatchObject({ done: false });
        const other = yield* s.call("create_dashboard_page", { book, name: "Other" });
        yield* s.call("rename_dashboard_page", { book, id: page.id, name: "Renamed" });
        expect((yield* reopened(book)).map((p) => p.name)).toEqual(["Renamed", "Other"]);
        yield* s.call("delete_dashboard_page", { book, id: page.id });
        expect(yield* reopened(book)).toMatchObject([{ id: other.id, isDefault: true }]);
        yield* s.call("undo", { book });
        expect((yield* pages(book)).find((p) => p.id === page.id)).toMatchObject({
          name: "Renamed",
          isDefault: true,
        });
        yield* s.call("redo", { book });
        expect(yield* pages(book)).toHaveLength(1);
      }),
  );

  it.effect("gives every widget its own copy: no change reaches another widget or the report", () =>
    Effect.gen(function* givesEveryWidgetItsOwnCopy() {
      const { book, page } = yield* create();
      const saved = yield* report(book);
      const first = yield* add(book, page.id, saved.id);
      expect(first).toMatchObject({
        definition: saved.definition,
        config: { title: "Savings" },
      });
      const second = yield* s.call("copy_widget", { book, id: first.id, pageId: page.id });
      const duplicate = yield* s.call("duplicate_dashboard_page", {
        book,
        id: page.id,
        name: "Copy",
      });
      yield* s.call("update_saved_report", {
        book,
        id: saved.id,
        settings: { mode: "trend" },
        name: "Changed",
      });
      const changed = yield* s.call("update_widget", {
        book,
        id: second.id,
        settings: { interval: "Yearly" },
        config: { ...config(), title: "Only this card", presentation: { collapsed: true } },
      });
      expect(changed.definition?.settings).toEqual({ interval: "Yearly" });
      const others = (yield* pages(book))
        .flatMap((p) => p.widgets)
        .filter((w) => w.type === "net-worth-card" && w.id !== second.id);
      expect(others.map((w) => [w.pageId, w.config?.title, w.definition?.settings])).toEqual([
        [page.id, "Savings", { mode: "stacked" }],
        [duplicate.id, "Savings", { mode: "stacked" }],
        [duplicate.id, "Savings", { mode: "stacked" }],
      ]);
      expect(yield* s.call("get_saved_report", { book, id: saved.id })).toMatchObject({
        name: "Changed",
        definition: { settings: { mode: "trend" } },
      });
      yield* s.call("undo", { book });
      expect(
        (yield* pages(book)).flatMap((p) => p.widgets).find((w) => w.id === second.id),
      ).toEqual(second);
    }),
  );

  it.effect("deletes a saved report without touching the widgets made from it", () =>
    Effect.gen(function* deletesASavedReportWithoutTouching() {
      const { book, page } = yield* create();
      const saved = yield* report(book);
      yield* add(book, page.id, saved.id);
      const before = yield* pages(book);
      yield* s.call("delete_saved_report", { book, id: saved.id });
      expect((yield* s.fails("get_saved_report", { book, id: saved.id }))._tag).toBe("NotFound");
      expect(yield* pages(book)).toEqual(before);
      yield* s.call("undo", { book });
      expect(yield* s.call("get_saved_report", { book, id: saved.id })).toEqual(saved);
      expect(yield* pages(book)).toEqual(before);
    }),
  );

  it.effect("changes a widget's title when its settings name an account that is gone", () =>
    Effect.gen(function* changesAWidgetsTitleWhenIts() {
      const { book, page } = yield* create();
      const account = yield* s.call("create_account", { book, name: "Checking" });
      const widget = yield* s.call("add_widget", {
        book,
        pageId: page.id,
        type: "balance-forecast-card",
        settings: { accounts: [account.id] },
      });
      yield* s.call("close_account", { book, id: account.id });
      const titled = { ...present(widget.config), title: "Ahead" };
      expect(yield* s.call("update_widget", { book, id: widget.id, config: titled })).toMatchObject(
        { config: { title: "Ahead" }, definition: widget.definition },
      );
    }),
  );

  it.effect("keeps redo across identical definition, layout and default writes", () =>
    Effect.gen(function* keepsRedoAcrossIdenticalDefinitionLayout() {
      const { book, page } = yield* create();
      const saved = yield* report(book);
      const widget = yield* add(book, page.id, saved.id);
      yield* s.call("rename_dashboard_page", { book, id: page.id, name: "Changed" });
      yield* s.call("undo", { book });
      yield* s.call("rename_dashboard_page", { book, id: page.id, name: "Today" });
      yield* s.call("set_default_dashboard", { book, id: page.id });
      yield* s.call("update_saved_report", {
        book,
        id: saved.id,
        settings: saved.definition.settings,
      });
      yield* s.call("update_widget", {
        book,
        id: widget.id,
        x: widget.x,
        config: present(widget.config),
      });
      expect(yield* s.call("redo", { book })).toMatchObject({ done: true });
      expect((yield* pages(book))[0]?.name).toBe("Changed");
    }),
  );

  it.effect("validates closed inputs, references, types, scope, dates and layout atomically", () =>
    Effect.gen(function* validatesClosedInputsReferencesTypesScope() {
      const { book, page } = yield* create();
      const saved = yield* report(book);
      const widget = yield* add(book, page.id, saved.id);
      for (const input of [
        { ...definition(), settings: { unknown: true } },
        { ...definition(), settings: { timeFrame: { start: "2026-02-30", end: "2026-03-01" } } },
        { ...definition(), settings: { timeFrame: { start: "2026-03", end: "2026-02" } } },
      ]) {
        expect(
          (yield* s.fails("create_saved_report", { book, name: "Invalid", definition: input }))
            ._tag,
        ).toBe("InvalidRequest");
      }

      expect(
        (yield* s.fails("create_saved_report", {
          book,
          name: "Invalid",
          definition: {
            ...definition(),
            scope: { accounts: { mode: "selected", ids: ["missing"] } },
          },
        }))._tag,
      ).toBe("NotFound");
      expect(
        (yield* s.fails("add_widget", {
          book,
          pageId: page.id,
          type: "cash-flow-card",
          reportId: saved.id,
          config: config(),
        }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("add_widget", {
          book,
          pageId: page.id,
          type: "net-worth-card",
          reportId: "missing",
          config: config(),
        }))._tag,
      ).toBe("NotFound");
      expect(
        (yield* s.fails("update_widget", {
          book,
          id: widget.id,
          config: { ...config(), settings: { mode: "trend" } },
        }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("update_widget", { book, id: widget.id, meta: { future: true } }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("update_widget", {
          book,
          id: widget.id,
          meta: { timeFrame: { start: "2026-01", future: true } },
        }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("update_widgets", {
          book,
          widgets: [
            { id: widget.id, x: 1 },
            { id: widget.id, x: 2 },
          ],
        }))._tag,
      ).toBe("InvalidRequest");
      const other = yield* add(book, page.id, saved.id);
      expect(
        (yield* s.fails("update_widgets", {
          book,
          widgets: [
            { id: widget.id, y: 90 },
            { id: other.id, width: 13 },
          ],
        }))._tag,
      ).toBe("InvalidRequest");
      expect((yield* pages(book))[0]?.widgets.find((w) => w.id === widget.id)?.y).toBe(widget.y);
    }),
  );

  it.effect(
    "adds a report widget with the settings given, or its type's, and saves no report",
    () =>
      Effect.gen(function* addsAReportWidgetWithThe() {
        const { book, page } = yield* create();
        expect(yield* s.call("list_saved_reports", { book })).toEqual([]);
        const first = yield* s.call("add_widget", {
          book,
          pageId: page.id,
          type: "summary-card",
          settings: { content: { type: "sum" } },
          config: { ...config(), presentation: { fontSize: 32 } },
        });
        expect(first).toMatchObject({
          config: { title: null },
          definition: { type: "summary", settings: { content: { type: "sum" } } },
        });
        expect(
          yield* s.call("add_widget", { book, pageId: page.id, type: "net-worth-card" }),
        ).toMatchObject({
          config: { title: null },
          definition: { type: "net-worth", settings: {} },
        });
        const saved = yield* report(book);
        for (const input of [
          { type: "net-worth-card", reportId: saved.id, settings: {} },
          { type: "markdown-card", settings: {} },
          { type: "summary-card", settings: { unknown: true } },
        ]) {
          expect((yield* s.fails("add_widget", { book, pageId: page.id, ...input }))._tag).toBe(
            "InvalidRequest",
          );
        }
        const insight = present(page.widgets[0]);
        expect((yield* s.fails("update_widget", { book, id: insight.id, settings: {} }))._tag).toBe(
          "InvalidRequest",
        );
        expect(yield* s.call("list_saved_reports", { book })).toEqual([saved]);
      }),
  );

  it.effect("reorders, resets and changes defaults with reversible relationships", () =>
    Effect.gen(function* reordersResetsAndChangesDefaultsWith() {
      const { book, page } = yield* create();
      const other = yield* s.call("create_dashboard_page", { book, name: "Other" });
      expect((yield* s.fails("reorder_dashboard_pages", { book, ids: [other.id] }))._tag).toBe(
        "InvalidRequest",
      );
      yield* s.call("reorder_dashboard_pages", { book, ids: [other.id, page.id] });
      expect((yield* pages(book)).map((p) => p.id)).toEqual([other.id, page.id]);
      yield* s.call("set_default_dashboard", { book, id: other.id });
      yield* s.call("reset_dashboard_page", { book, id: other.id });
      expect((yield* pages(book))[0]?.widgets).toHaveLength(6);
      yield* s.call("undo", { book });
      expect((yield* pages(book))[0]?.widgets).toHaveLength(0);
      yield* s.call("redo", { book });
      expect((yield* pages(book))[0]?.widgets).toHaveLength(6);
      yield* s.call("delete_dashboard_page", { book, id: other.id });
      expect(yield* pages(book)).toMatchObject([{ id: page.id, isDefault: true }]);
      yield* s.call("undo", { book });
      expect((yield* pages(book)).find((p) => p.id === other.id)).toMatchObject({
        isDefault: true,
      });
    }),
  );

  it.effect(
    "upgrades old rows once, preserves raw and financial data, and intentionally resets history",
    () =>
      Effect.gen(function* upgradesOldRowsOncePreservesRaw() {
        const file = yield* olderBook();
        const financial = inspect(file, "SELECT * FROM postings ORDER BY id");
        const upgraded = yield* pages("old");
        expect(upgraded.map((p) => p.name)).toEqual(["Main", "Today"]);
        const main = present(upgraded[0]);
        expect(main).toMatchObject({ id: "main", sortOrder: 4 });
        expect(main.widgets.some((w) => w.id === "frozen")).toBe(false);
        expect(main.widgets.find((w) => w.id === "w1")).toMatchObject({
          x: 0,
          y: 0,
          width: 4,
          availability: "available",
        });
        for (const id of ["w1", "w2"]) {
          expect(main.widgets.find((w) => w.id === id)).toMatchObject({
            config: { title: "Legacy" },
            definition: { type: "net-worth", settings: { mode: "stacked" } },
          });
        }
        expect(main.widgets.find((w) => w.id === "linked")).toMatchObject({
          config: { title: "Short" },
          definition: { type: "custom", settings: { groupBy: "Payee" } },
        });
        expect((yield* s.call("list_saved_reports", { book: "old" })).map((r) => r.name)).toEqual([
          "Custom",
        ]);
        expect(main.widgets.find((w) => w.id === "missing")).toMatchObject({
          definition: null,
          availability: "missing-report",
        });
        expect(main.widgets.find((w) => w.id === "malformed")?.availability).toBe("invalid-config");
        expect(inspect(file, "SELECT meta FROM widgets WHERE id = 'w1'")).toEqual([
          { meta: oldMeta },
        ]);
        expect(
          inspect(file, "SELECT legacy_definition FROM custom_reports WHERE id = 'custom'"),
        ).toEqual([{ legacy_definition: oldDefinition }]);
        expect(inspect(file, "SELECT * FROM postings ORDER BY id")).toEqual(financial);
        expect(inspect(file, "SELECT name FROM products")).toEqual([{ name: "Milk" }]);
        expect(yield* s.call("undo", { book: "old" })).toMatchObject({ done: false });
        expect(yield* s.call("redo", { book: "old" })).toMatchObject({ done: false });
        yield* s.call("create_transaction", {
          book: "old",
          account: "cash",
          date: "2026-01-02",
          amount: -50,
        });
        yield* s.call("undo", { book: "old" });
        expect(inspect(file, "SELECT * FROM postings ORDER BY id")).toEqual(financial);
        yield* s.call("redo", { book: "old" });
        expect(
          inspect(
            file,
            "SELECT transaction_id FROM postings GROUP BY transaction_id HAVING sum(amount) != 0",
          ),
        ).toEqual([]);
        yield* s.call("undo", { book: "old" });
        const count = (yield* s.call("list_saved_reports", { book: "old" })).length;
        yield* s.call("rename_dashboard_page", { book: "old", id: "main", name: "New name" });
        expect((yield* reopened("old"))[0]?.name).toBe("New name");
        yield* s.call("undo", { book: "old" });
        expect((yield* pages("old"))[0]?.name).toBe("Main");
        expect(yield* s.call("list_saved_reports", { book: "old" })).toHaveLength(count);
        const widget = present(main.widgets.find((w) => w.id === "w1"));
        yield* s.call("update_widget", {
          book: "old",
          id: widget.id,
          config: { ...present(widget.config), title: "Changed" },
        });
        expect(inspect(file, "SELECT meta FROM widgets WHERE id = 'w1'")).toEqual([
          { meta: oldMeta },
        ]);
        yield* s.call("reset_dashboard_page", { book: "old", id: "main" });
        expect(inspect(file, "SELECT meta FROM widgets WHERE id = 'frozen'")).toEqual([
          { meta: '{"reportType":"item-spending","name":"Private purchase widget"}' },
        ]);
      }),
  );

  it.effect.each(["marker", "placement"])(
    "rolls back initialization and history reset together on %s failure",
    (target) =>
      Effect.gen(function* rollsBackInitializationAndHistoryReset() {
        const file = yield* olderBook();
        openDatabase(file).close();
        const db = new DatabaseSync(file);
        db.exec(
          "INSERT INTO undo_log (group_id, stack, statement) VALUES (1, 'undo', 'SELECT 1'), (2, 'redo', 'SELECT 1')",
        );
        db.exec(
          target === "marker"
            ? "CREATE TRIGGER fail_home BEFORE INSERT ON settings WHEN new.key = 'homeInitializedVersion' BEGIN SELECT RAISE(ABORT, 'fixture failure'); END"
            : "CREATE TRIGGER fail_home BEFORE UPDATE ON widgets WHEN old.id = 'w1' BEGIN SELECT RAISE(ABORT, 'fixture failure'); END",
        );
        db.close();
        expect((yield* s.fails("list_dashboard_pages", { book: "old" }))._tag).toBe("StorageError");
        expect(inspect(file, "SELECT count(*) AS n FROM undo_log")).toEqual([{ n: 2 }]);
        expect(inspect(file, "SELECT definition FROM custom_reports WHERE id = 'custom'")).toEqual([
          { definition: oldDefinition },
        ]);
        expect(inspect(file, "SELECT name FROM dashboard_pages")).toEqual([{ name: "Main" }]);
        const retry = new DatabaseSync(file);
        retry.exec("DROP TRIGGER fail_home");
        retry.close();
        expect(yield* pages("old")).toHaveLength(2);
      }),
  );

  it.effect(
    "repairs unavailable cards explicitly and keeps their settings in backups and restore",
    () =>
      Effect.gen(function* repairsUnavailableCardsExplicitlyAndPreserves() {
        const file = yield* olderBook();
        yield* pages("old");
        const saved = yield* report("old");
        expect(
          (yield* s.fails("repair_widget", {
            book: "old",
            id: "w1",
            type: "net-worth-card",
            reportId: saved.id,
            config: config(),
          }))._tag,
        ).toBe("InvalidRequest");
        yield* s.call("repair_widget", {
          book: "old",
          id: "malformed",
          type: "net-worth-card",
          reportId: saved.id,
          config: config(),
        });
        expect(inspect(file, "SELECT meta FROM widgets WHERE id = 'malformed'")).toEqual([
          { meta: "not json" },
        ]);
        const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
        const path = s.path.join(folder, "backup.sqlite");
        yield* s.call("export_book", { book: "old", path });
        const restored = yield* s.call("restore_book", { path, name: "Restored" });
        const restoredPages = yield* pages(restored.id);
        expect(
          restoredPages.flatMap((p) => p.widgets).find((w) => w.id === "malformed"),
        ).toMatchObject({
          config: { title: "Savings" },
          definition: saved.definition,
          availability: "available",
        });
        expect(restoredPages).toHaveLength(2);
        expect(inspect(restored.file, "SELECT name FROM products")).toEqual([{ name: "Milk" }]);
      }),
  );
});
