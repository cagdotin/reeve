import { Effect, Exit, Layer, Logger, Schema } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the processes wait for each other synchronously, between two node:sqlite calls.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { whileLocked } from "../src/book-files.ts";
import { Books } from "../src/books.ts";
import { inTransaction, openDatabase, reverseLatest } from "../src/db/open.ts";
import { rowReader } from "../src/db/rows.ts";
import { bookIds } from "../src/home.ts";
import { runOperation } from "../src/operations.ts";

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const ROWS_PER_WRITE = 2;

const OPENERS = 2;

const OPENS = 40;

const NEW_BOOKS = 20;

const NEW_BOOK_OPENERS = 3;

const UNDOERS = 3;

const TOGETHER = 2;

const PAYEES = 6;

const COUNTED = 200;

const [role = "", file = ""] = process.argv.slice(2);

const writeWhileOthersOpen = () => {
  const { client, close } = openDatabase(file);
  const finished = client.prepare("SELECT count(*) AS count FROM tags WHERE id GLOB 'opener-*'");
  const recorded = client.prepare(
    "SELECT count(*) AS count FROM undo_log WHERE group_id = (SELECT max(group_id) FROM undo_log)",
  );
  let incomplete = 0;
  for (let n = 0; Count.one(finished).count < OPENERS; n += 1) {
    inTransaction(client, () => {
      client.prepare("INSERT INTO tags (id, tag) VALUES (?, ?)").run(`t${n}`, `t${n}`);
      client.prepare("INSERT INTO notes (id, note) VALUES (?, 'x')").run(`t${n}`);
    });
    if (Count.one(recorded).count !== ROWS_PER_WRITE) {
      incomplete += 1;
    }
  }
  close();
  return incomplete;
};

const openAgainAndAgain = () => {
  let failed = 0;
  for (let n = 0; n < OPENS; n += 1) {
    try {
      openDatabase(file).close();
    } catch {
      failed += 1;
    }
  }
  const { client, close } = openDatabase(file);
  const name = `opener-${process.pid}`;
  client.prepare("INSERT INTO tags (id, tag) VALUES (?, ?)").run(name, name);
  close();
  return failed;
};

const waitForTheOthers = (at: string, processes: number) => {
  const started = `${at}.started`;
  mkdirSync(started, { recursive: true });
  writeFileSync(`${started}/${process.pid}`, "");
  let found = 0;
  while (found < processes) {
    found = readdirSync(started).length;
  }
};

const openNewBooks = () => {
  let failed = 0;
  for (let n = 0; n < NEW_BOOKS; n += 1) {
    waitForTheOthers(`${file}-${n}`, NEW_BOOK_OPENERS);
    try {
      openDatabase(`${file}-${n}`).close();
    } catch {
      failed += 1;
    }
  }
  return failed;
};

const addPayeesToEveryBook = () =>
  Effect.runSync(
    Effect.gen(function* addPayees() {
      let failed = 0;
      for (const book of bookIds(file)) {
        waitForTheOthers(`${file}/${book}`, TOGETHER);
        for (let n = 0; n < PAYEES; n += 1) {
          const added = yield* Effect.exit(
            runOperation("create_payee", { book, name: `${process.pid} ${n}` }),
          );
          failed += Exit.isFailure(added) ? 1 : 0;
        }
      }
      return failed;
    }).pipe(Effect.provide(Books.layer({ home: file }).pipe(Layer.provideMerge(Logger.layer([]))))),
  );

const inTheBook = (...operations: readonly (readonly [string, object])[]) =>
  Effect.runSync(
    Effect.forEach(operations, ([name, input]) => runOperation(name, input), {
      discard: true,
    }).pipe(Effect.as(0), Effect.provide(Books.layer({ home: file }))),
  );

const ADD_PAYEE = ["create_payee", { name: "Elsewhere" }] as const;

const UNDO = ["undo", {}] as const;

const countWhileLocked = () => {
  waitForTheOthers(file, TOGETHER);
  for (let n = 0; n < COUNTED; n += 1) {
    whileLocked(file, () => {
      writeFileSync(file, String(Number(readFileSync(file, "utf-8")) + 1));
      if (n % 2 === 0) {
        rmSync(`${file}-opened.lock`);
      }
    });
  }
  return 0;
};

const undoAll = () => {
  const { client, close } = openDatabase(file);
  waitForTheOthers(file, UNDOERS);
  let undone = 0;
  while (reverseLatest(client, "undo")) {
    undone += 1;
  }
  close();
  return undone;
};

const roles = new Map([
  ["write", writeWhileOthersOpen],
  ["open", openAgainAndAgain],
  ["open-new", openNewBooks],
  ["undo", undoAll],
  ["add-payees", addPayeesToEveryBook],
  ["add-payee", () => inTheBook(ADD_PAYEE)],
  ["undo-and-add-payee", () => inTheBook(UNDO, ADD_PAYEE)],
  ["undo-and-redo", () => inTheBook(UNDO, ["redo", {}])],
  ["count", countWhileLocked],
]);

process.stdout.write(String(roles.get(role)?.()));
