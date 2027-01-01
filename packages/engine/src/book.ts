import { BookSettings, InvalidRequest, NotFound } from "@reeve/contract";
import type { BookSettings as Settings } from "@reeve/contract";
import { eq } from "drizzle-orm";
import type { DatabaseSync } from "node:sqlite";
import { Schema } from "effect";
import type { Db } from "./db/open.ts";
import * as t from "./db/schema.ts";
import { nowMillis } from "./clock.ts";
import type { StepAuthors } from "./step-authors.ts";

export interface Book {
  readonly id: string;
  readonly file: string;
  readonly db: Db;
  readonly client: DatabaseSync;
  readonly authors: StepAuthors;
  readonly caller: string | null;
  readonly report: (message: string, cause: unknown) => void;
}

// @effect-diagnostics-next-line cryptoRandomUUID:off -- Ids and temp names are drawn synchronously inside a node:sqlite transaction, outside any Effect.
export const newId = (): string => crypto.randomUUID();

export const invalid = (message: string): never => {
  throw new InvalidRequest({ message });
};

export const notFound = (entity: string, id: string): never => {
  throw new NotFound({ entity, id });
};

const DEFAULT_SETTINGS: Settings = {
  name: "My Budget",
  currency: "USD",
  budgetType: "envelope",
  numberFormat: "comma-dot",
  dateFormat: "MM/dd/yyyy",
  firstDayOfWeek: 0,
  hideFraction: false,
  categoryDepth: 3,
  autoApplyReceipts: false,
  bankAutoSync: false,
};

const decodeSettings = Schema.decodeUnknownSync(BookSettings);

export const readSettings = (db: Db): Settings => {
  const rows = db.select().from(t.settings).all();
  const stored = Object.fromEntries(
    rows.map((row) => {
      const value: unknown = JSON.parse(row.value);
      return [row.key, value];
    }),
  );
  return decodeSettings({ ...DEFAULT_SETTINGS, ...stored });
};

export const writeSettings = (db: Db, change: Partial<Settings>) => {
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) {
      continue;
    }
    db.insert(t.settings)
      .values({ key, value: JSON.stringify(value) })
      .onConflictDoUpdate({ target: t.settings.key, set: { value: JSON.stringify(value) } })
      .run();
  }
};

export const notesOf = (db: Db): Map<string, string> =>
  new Map(
    db
      .select()
      .from(t.notes)
      .all()
      .map((row) => [row.id, row.note]),
  );

export const refuseNoteOnNothing = (db: Db, id: string) => {
  if (/^budget-\d{4}-\d{2}$/u.test(id)) {
    return;
  }
  const account = db.select().from(t.accounts).where(eq(t.accounts.id, id)).get();
  const group = db.select().from(t.categoryGroups).where(eq(t.categoryGroups.id, id)).get();
  if (account === undefined && group === undefined) {
    notFound("account, category or group", id);
  }
};

export const setNote = (db: Db, id: string, note: string | null) => {
  if (note === null || note.trim() === "") {
    db.delete(t.notes).where(eq(t.notes.id, id)).run();
    return null;
  }

  db.insert(t.notes)
    .values({ id, note })
    .onConflictDoUpdate({ target: t.notes.id, set: { note } })
    .run();
  return note;
};

export const systemAccount = (db: Db, system: "opening" | "uncategorized"): string => {
  const found = db
    .select({ id: t.accounts.id })
    .from(t.accounts)
    .where(eq(t.accounts.system, system))
    .get();
  if (found !== undefined) {
    return found.id;
  }
  const id = newId();
  db.insert(t.accounts)
    .values({
      id,
      name: system === "opening" ? "Opening Balances" : "Uncategorized",
      type: system === "opening" ? "equity" : "expense",
      system,
      hidden: true,
      createdAt: nowMillis(),
    })
    .run();
  return id;
};
