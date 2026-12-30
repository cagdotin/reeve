// @effect-diagnostics nodeBuiltinImport:off -- the claim is a SQLite exclusive transaction taken synchronously before the server listens, so the OS drops it when the process dies.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Predicate, Schema } from "effect";

const SERVER_LOCK_FILE = ".server-lock";

const SQLITE_BUSY = 5;

export class HomeTaken extends Schema.TaggedError<HomeTaken>()("HomeTaken", {
  home: Schema.String.annotate({ description: "The reeve home another server holds." }),
}) {
  readonly code = "REEVE_HOME_TAKEN";

  override get message(): string {
    return `Another reeve server runs for ${this.home}. Use it, or stop it first.`;
  }
}

export const claimHome = (home: string): (() => void) => {
  mkdirSync(home, { recursive: true });
  const db = new DatabaseSync(path.join(home, SERVER_LOCK_FILE), { timeout: 0 });

  try {
    db.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    db.close();

    if (Predicate.hasProperty(error, "errcode") && error.errcode === SQLITE_BUSY) {
      throw new HomeTaken({ home });
    }

    throw error;
  }

  return () => {
    db.close();
  };
};
