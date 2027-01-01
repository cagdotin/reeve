// @effect-diagnostics nodeBuiltinImport:off -- A copy of a book is written and checked synchronously beside node:sqlite.
import { Schema } from "effect";
import { closeSync, fsyncSync, openSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { rowReader } from "./rows.ts";

const Finding = rowReader(Schema.Struct({ integrity_check: Schema.String }));

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

export const integrityProblems = (client: DatabaseSync): string[] =>
  Finding.all(client.prepare("PRAGMA integrity_check")).flatMap(({ integrity_check: found }) =>
    found === "ok" ? [] : [found],
  );

export const flushToDisk = (file: string) => {
  const descriptor = openSync(file, "r");
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
};

export const refuseWhatIsNoBook = (client: DatabaseSync) => {
  Count.one(client.prepare("SELECT count(*) AS count FROM settings"));
};

const refuseUnreadableCopy = (file: string) => {
  const client = new DatabaseSync(file, { readOnly: true });
  try {
    const [problem] = integrityProblems(client);
    if (problem !== undefined) {
      throw new Error(`The copy of the book is damaged: ${problem}`);
    }
    refuseWhatIsNoBook(client);
  } finally {
    client.close();
  }
};

export const writeCheckedCopy = (client: DatabaseSync, file: string) => {
  client.prepare("VACUUM INTO ?").run(file);
  refuseUnreadableCopy(file);
  flushToDisk(file);
};
