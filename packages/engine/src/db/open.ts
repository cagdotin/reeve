import { drizzle } from "drizzle-orm/node-sqlite";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { Schema } from "effect";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { migrations } from "./migrations.gen.ts";
import { nowMillis } from "../clock.ts";
import { defined } from "../defined.ts";
import { rowReader } from "./rows.ts";
import type { Slices } from "../slices.ts";

export type Db = NodeSQLiteDatabase;

interface Database {
  readonly db: Db;
  readonly client: DatabaseSync;
  readonly close: () => void;
}

const UNDONE_TABLES = [
  "settings",
  "category_groups",
  "accounts",
  "payees",
  "payees_apart",
  "dismissed_account_suggestions",
  "transactions",
  "postings",
  "imported_rows",
  "budgets",
  "budget_months",
  "notes",
  "rules",
  "schedules",
  "tags",
  "dashboard_pages",
  "widgets",
  "custom_reports",
  "item_categories",
  "products",
  "product_aliases",
  "receipts",
  "receipt_lines",
  "receipt_adjustments",
  "receipt_payments",
  "receipt_refusals",
  "receipt_photos",
];

const GOES_WITH_ITS_ACCOUNT = {
  seen_imports: () => "",
  left_out_lines: () => "",
  bank_links: () =>
    ` || ' WHERE EXISTS (SELECT 1 FROM bank_connections WHERE id = ' || quote(old.connection_id)
      || ') AND NOT EXISTS (SELECT 1 FROM bank_links WHERE provider_account_id = ' || quote(old.provider_account_id)
      || ' OR identification_hash = ' || quote(old.identification_hash) || ')'`,
};

export const UNDO_DEPTH = 100;

const Named = rowReader(Schema.Struct({ name: Schema.String }));

const Trigger = rowReader(Schema.Struct({ name: Schema.String, sql: Schema.String }));

const LatestUndo = rowReader(Schema.Struct({ id: Schema.NullOr(Schema.Finite) }));

const StepTaken = rowReader(Schema.Struct({ step: Schema.NullOr(Schema.Finite) }));

const UndoStatement = rowReader(Schema.Struct({ seq: Schema.Finite, statement: Schema.String }));

export const atomically = <A>(client: DatabaseSync, write: () => A): A => {
  client.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    client.exec("COMMIT");
    return result;
  } catch (error) {
    if (client.isTransaction) {
      client.exec("ROLLBACK");
    }
    throw error;
  }
};

export const attempt = <A>(
  client: DatabaseSync,
  write: () => A,
  onFailure: (cause: unknown) => void,
): A | undefined => {
  client.exec("SAVEPOINT attempt");
  try {
    const result = write();
    client.exec("RELEASE attempt");
    return result;
  } catch (error) {
    if (!client.isTransaction) {
      throw error;
    }
    client.exec("ROLLBACK TO attempt; RELEASE attempt");
    onFailure(error);
    return undefined;
  }
};

const HAS_MIGRATIONS = "SELECT name FROM sqlite_master WHERE name = '__migrations'";

const appliedMigrations = (client: DatabaseSync): ReadonlySet<string> =>
  Named.get(client.prepare(HAS_MIGRATIONS)) === undefined
    ? new Set()
    : new Set(Named.all(client.prepare("SELECT name FROM __migrations")).map((row) => row.name));

const pendingMigrations = (client: DatabaseSync) => {
  const applied = appliedMigrations(client);
  return migrations.filter((migration) => !applied.has(migration.name));
};

const ABANDONED_MIGRATIONS = [
  "20261109231458_chemical_marvex",
  "20261110080611_tired_magus",
  "20261110081823_clumsy_miracleman",
];

const refuseNewerBook = (client: DatabaseSync) => {
  const known = new Set([
    ...migrations.map((migration) => migration.name),
    ...ABANDONED_MIGRATIONS,
  ]);
  const unknown = [...appliedMigrations(client)].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(
      `a newer reeve wrote this book: it has the update ${unknown.join(", ")}, which this reeve does not know. Update this reeve, or open the book with the newer one. Nothing in the book was changed`,
    );
  }
};

const applyMigrations = (client: DatabaseSync, pending: typeof migrations) => {
  client.exec(
    "CREATE TABLE IF NOT EXISTS __migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );
  for (const migration of pending) {
    for (const statement of migration.sql.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") {
        client.exec(statement);
      }
    }
    client
      .prepare("INSERT INTO __migrations (name, applied_at) VALUES (?, ?)")
      .run(migration.name, nowMillis());
  }
};

export const quoteId = (name: string) => `"${name.replaceAll('"', '""')}"`;

const recordUndo = (statement: string) =>
  `INSERT INTO undo_log (group_id, stack, statement) SELECT group_id, stack, ${statement} FROM undo_state WHERE id = 1;`;

const columnsOf = (client: DatabaseSync, table: string) =>
  Named.all(client.prepare(`PRAGMA table_info(${quoteId(table)})`)).map((column) => column.name);

const literals = (columns: readonly string[]) =>
  columns.map((column) => `quote(old.${quoteId(column)})`).join(" || ', ' || ");

const cascadeTriggersOf = (client: DatabaseSync) =>
  Object.entries(GOES_WITH_ITS_ACCOUNT).map(([table, onlyWhere]) => {
    const columns = columnsOf(client, table);
    const names = ["rowid", ...columns.map(quoteId)].join(", ").replaceAll("'", "''");
    const rowid = `'CASE WHEN EXISTS (SELECT 1 FROM ${quoteId(table)} WHERE rowid = ' || old.rowid || ') THEN NULL ELSE ' || old.rowid || ' END, '`;
    // oxlint-disable-next-line ledger/one-postings-path -- Undo puts back rows that went with their account; none is a posting.
    const back = `'INSERT INTO ${quoteId(table)} (${names}) SELECT ' || ${rowid} || ${literals(columns)}${onlyWhere()}`;
    return `CREATE TRIGGER undo_${table}_delete BEFORE DELETE ON ${quoteId(table)}
      WHEN (SELECT active FROM undo_state WHERE id = 1)
        AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = old.account_id) BEGIN
        ${recordUndo(back)}
      END`;
  });

const undoTriggersOf = (client: DatabaseSync, table: string): string[] => {
  const columns = columnsOf(client, table);
  const when = "WHEN (SELECT active FROM undo_state WHERE id = 1)";
  const t = quoteId(table);
  const assignments = columns
    .map(
      (column) => `'${quoteId(column).replaceAll("'", "''")} = ' || quote(old.${quoteId(column)})`,
    )
    .join(" || ', ' || ");
  const names = ["rowid", ...columns.map(quoteId)].join(", ").replaceAll("'", "''");
  const values = ["old.rowid", ...columns.map((column) => `quote(old.${quoteId(column)})`)].join(
    " || ', ' || ",
  );
  const quoted = t.replaceAll("'", "''");
  // oxlint-disable-next-line ledger/one-postings-path -- Undo and redo put back rows an earlier write already checked, one row at a time.
  const undoInsert = `'DELETE FROM ${quoted} WHERE rowid = ' || new.rowid`;
  // oxlint-disable-next-line ledger/one-postings-path -- Undo and redo put back rows an earlier write already checked, one row at a time.
  const undoUpdate = `'UPDATE ${quoted} SET ' || ${assignments} || ' WHERE rowid = ' || old.rowid`;
  // oxlint-disable-next-line ledger/one-postings-path -- Undo and redo put back rows an earlier write already checked, one row at a time.
  const undoDelete = `'INSERT INTO ${quoted} (${names}) VALUES (' || ${values} || ')'`;
  return [
    `CREATE TRIGGER undo_${table}_insert AFTER INSERT ON ${t} ${when} BEGIN
        ${recordUndo(undoInsert)}
      END`,
    `CREATE TRIGGER undo_${table}_update AFTER UPDATE ON ${t} ${when} BEGIN
        ${recordUndo(undoUpdate)}
      END`,
    `CREATE TRIGGER undo_${table}_delete BEFORE DELETE ON ${t} ${when} BEGIN
        ${recordUndo(undoDelete)}
      END`,
  ];
};

const undoTriggers = (client: DatabaseSync) => [
  ...UNDONE_TABLES.flatMap((table) => undoTriggersOf(client, table)),
  ...cascadeTriggersOf(client),
];

const installedUndoTriggers = (client: DatabaseSync) =>
  Trigger.all(
    client.prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'undo_*'",
    ),
  );

const dropUndoTriggers = (client: DatabaseSync) => {
  for (const { name } of installedUndoTriggers(client)) {
    client.exec(`DROP TRIGGER ${quoteId(name)}`);
  }
};

const isUpToDate = (client: DatabaseSync): boolean => {
  if (pendingMigrations(client).length > 0) {
    return false;
  }
  const installed = new Set(installedUndoTriggers(client).map((trigger) => trigger.sql));
  const wanted = undoTriggers(client);
  return installed.size === wanted.length && wanted.every((trigger) => installed.has(trigger));
};

const bringUpToDate = (client: DatabaseSync, copyBeforeMigrating?: () => void) => {
  if (isUpToDate(client)) {
    return;
  }
  atomically(client, () => {
    refuseNewerBook(client);
    if (isUpToDate(client)) {
      return;
    }
    const pending = pendingMigrations(client);
    if (pending.length > 0 && appliedMigrations(client).size > 0) {
      copyBeforeMigrating?.();
    }
    dropUndoTriggers(client);
    applyMigrations(client, pending);
    client.exec(
      "INSERT OR IGNORE INTO undo_state (id, group_id, stack, active) VALUES (1, 0, 'undo', 0)",
    );
    for (const trigger of undoTriggers(client)) {
      client.exec(trigger);
    }
  });
};

const LOCK_WAIT_MS = 10_000;

const connect = (file: string | URL) => new DatabaseSync(file, { timeout: LOCK_WAIT_MS });

const SQLITE_BUSY = 5;

const SQLITE_BUSY_RECOVERY = 261;

const SQLITE_BUSY_SNAPSHOT = 517;

const SQLITE_BUSY_TIMEOUT = 773;

export const isBusy = Schema.is(
  Schema.Struct({
    errcode: Schema.Literals([
      SQLITE_BUSY,
      SQLITE_BUSY_RECOVERY,
      SQLITE_BUSY_SNAPSHOT,
      SQLITE_BUSY_TIMEOUT,
    ]),
  }),
);

const waitAtMost = (client: DatabaseSync, millis: number) => {
  client.exec(`PRAGMA busy_timeout = ${Math.max(0, millis)}`);
};

const waitForExclusiveLock = (client: DatabaseSync) => {
  client.exec("BEGIN EXCLUSIVE; ROLLBACK;");
};

const switchToWal = (client: DatabaseSync) => {
  const deadline = nowMillis() + LOCK_WAIT_MS;
  for (;;) {
    try {
      client.exec("PRAGMA journal_mode = WAL");
      waitAtMost(client, LOCK_WAIT_MS);
      return;
    } catch (error) {
      if (!isBusy(error) || nowMillis() >= deadline) {
        throw error;
      }
    }
    waitAtMost(client, deadline - nowMillis());
    waitForExclusiveLock(client);
    waitAtMost(client, deadline - nowMillis());
  }
};

const existing = (file: string): URL => {
  const url = pathToFileURL(file);
  url.searchParams.set("mode", "rw");
  return url;
};

export const openWriter = (file: string): Database => {
  const client = connect(existing(file));
  client.exec("PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;");
  return {
    db: drizzle({ client }),
    client,
    close: () => {
      client.close();
    },
  };
};

export const openDatabase = (file: string, copyBeforeMigrating?: () => void): Database => {
  const client = connect(file);
  try {
    refuseNewerBook(client);
    switchToWal(client);
    client.exec("PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;");
    bringUpToDate(client, copyBeforeMigrating);
  } catch (error) {
    client.close();
    throw error;
  }
  return {
    db: drizzle({ client }),
    client,
    close: () => {
      client.close();
    },
  };
};

type UndoStack = "undo" | "redo";

const startUndoStep = (client: DatabaseSync, stack?: UndoStack) => {
  client
    .prepare(
      "UPDATE undo_state SET group_id = (SELECT coalesce(max(group_id), 0) + 1 FROM undo_log), stack = ?, active = 1 WHERE id = 1",
    )
    .run(stack ?? "undo");
};

const endUndoStep = (client: DatabaseSync, stack?: UndoStack) => {
  client.exec("UPDATE undo_state SET active = 0 WHERE id = 1");
  if (stack === undefined) {
    client.exec(
      `DELETE FROM undo_log WHERE stack = 'redo'
         AND EXISTS (SELECT 1 FROM undo_log, undo_state
           WHERE undo_log.stack = 'undo' AND undo_log.group_id = undo_state.group_id)`,
    );
  }
  client
    .prepare(
      `DELETE FROM undo_log WHERE stack = 'undo' AND group_id NOT IN
        (SELECT DISTINCT group_id FROM undo_log WHERE stack = 'undo' ORDER BY group_id DESC LIMIT ?)`,
    )
    .run(UNDO_DEPTH);
};

type OnStep = (step: number) => void;

const stepTaken = (client: DatabaseSync): number | null =>
  StepTaken.one(
    client.prepare(
      "SELECT max(seq) AS step FROM undo_log WHERE group_id = (SELECT group_id FROM undo_state WHERE id = 1)",
    ),
  ).step;

export const inTransaction = <A>(
  client: DatabaseSync,
  write: () => A,
  options: {
    readonly record?: boolean;
    readonly stack?: UndoStack;
    readonly onStep?: OnStep;
  } = {},
): A => {
  if (options.record === false) {
    return atomically(client, write);
  }
  const { result, step } = atomically(client, () => {
    startUndoStep(client, options.stack);
    const written = write();
    endUndoStep(client, options.stack);
    return { result: written, step: stepTaken(client) };
  });
  if (step !== null) {
    options.onStep?.(step);
  }
  return result;
};

export type RecordStep = <A>(write: () => Slices<A>) => Slices<A>;

export const inSlicedTransaction = function* inSlicedTransaction<A>(
  client: DatabaseSync,
  write: (record: RecordStep) => Slices<A>,
  onStep: OnStep,
): Slices<A> {
  let step: number | null = null;
  const record = function* record<B>(recorded: () => Slices<B>): Slices<B> {
    startUndoStep(client);
    const result = yield* recorded();
    endUndoStep(client);
    step = stepTaken(client);
    return result;
  };
  client.exec("BEGIN IMMEDIATE");
  const result = yield* write(record);
  client.exec("COMMIT");
  if (step !== null) {
    onStep(step);
  }
  return result;
};

export const reverseLatest = (
  client: DatabaseSync,
  from: UndoStack,
  { refuse, ...options }: { readonly refuse?: OnStep | undefined; readonly onStep?: OnStep } = {},
): boolean =>
  inTransaction(
    client,
    () => {
      const latest = LatestUndo.one(
        client.prepare("SELECT max(group_id) AS id FROM undo_log WHERE stack = ?"),
        from,
      );
      if (latest.id === null) {
        return false;
      }
      const statements = UndoStatement.all(
        client.prepare("SELECT seq, statement FROM undo_log WHERE group_id = ? ORDER BY seq DESC"),
        latest.id,
      );
      refuse?.(defined(statements[0]).seq);
      client.prepare("DELETE FROM undo_log WHERE group_id = ?").run(latest.id);
      client.exec("PRAGMA defer_foreign_keys = ON");
      for (const { statement } of statements) {
        client.exec(statement);
      }
      return true;
    },
    { ...options, stack: from === "undo" ? "redo" : "undo" },
  );
