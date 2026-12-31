import { Schema } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the processes wait for each other synchronously, between two node:sqlite calls.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { inTransaction, openDatabase, reverseLatest } from "../src/db/open.ts";
import { rowReader } from "../src/db/rows.ts";

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const ROWS_PER_WRITE = 2;

const OPENERS = 2;

const OPENS = 40;

const NEW_BOOKS = 20;

const UNDOERS = 3;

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

const openNewBooks = () => {
  let failed = 0;
  for (let n = 0; n < NEW_BOOKS; n += 1) {
    try {
      openDatabase(`${file}-${n}`).close();
    } catch {
      failed += 1;
    }
  }
  return failed;
};

const waitForTheOthers = () => {
  const started = `${file}.started`;
  mkdirSync(started, { recursive: true });
  writeFileSync(`${started}/${process.pid}`, "");
  while (readdirSync(started).length < UNDOERS) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
  }
};

const undoAll = () => {
  const { client, close } = openDatabase(file);
  waitForTheOthers();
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
]);

process.stdout.write(String(roles.get(role)?.()));
