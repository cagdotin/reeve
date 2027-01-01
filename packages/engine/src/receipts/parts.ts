import { asc, eq, inArray } from "drizzle-orm";
import { invalid, newId } from "../book.ts";
import { changeRow } from "../db/change.ts";
import type { Db } from "../db/open.ts";
import { reorder } from "../ledger/order.ts";
import * as r from "./schema.ts";

interface Placed {
  readonly id?: string;
  readonly before?: string | null;
}

interface Part {
  readonly id: string;
  readonly receiptId: string;
  readonly position: number;
}

interface PartChanges<Entry extends Placed> {
  readonly entries?: readonly Entry[] | undefined;
  readonly remove?: readonly string[] | undefined;
  readonly insert: (part: Part, fields: Omit<Entry, keyof Placed>) => void;
  readonly change: (part: Part, fields: Omit<Entry, keyof Placed>) => void;
}

const TABLES = { line: r.receiptLines, adjustment: r.receiptAdjustments };

const partsOf = (db: Db, name: keyof typeof TABLES, receiptId: string): readonly Part[] => {
  const table = TABLES[name];
  return db
    .select({ id: table.id, receiptId: table.receiptId, position: table.position })
    .from(table)
    .where(eq(table.receiptId, receiptId))
    .orderBy(asc(table.position))
    .all();
};

const checkChanges = (
  name: keyof typeof TABLES,
  receiptId: string,
  parts: ReadonlyMap<string, Part>,
  entries: readonly Placed[],
  removed: ReadonlySet<string>,
) => {
  const checkOwn = (id: string) => {
    if (!parts.has(id)) {
      invalid(`The ${name} ${id} is not on receipt ${receiptId}`);
    }
  };
  for (const id of removed) {
    checkOwn(id);
  }
  const changed = new Set<string>();
  for (const { id, before = null } of entries) {
    if (id !== undefined) {
      checkOwn(id);
      if (changed.has(id)) {
        invalid(`The ${name} ${id} is given twice`);
      }
      if (removed.has(id)) {
        invalid(`The ${name} ${id} is both changed and deleted`);
      }
      changed.add(id);
    }
    if (before !== null) {
      checkOwn(before);
      if (before === id || removed.has(before)) {
        invalid(`A ${name} goes before one that stays, not before ${before}`);
      }
    }
  }
};

export const changeParts = <Entry extends Placed>(
  db: Db,
  name: keyof typeof TABLES,
  receiptId: string,
  { entries = [], remove = [], insert, change }: PartChanges<Entry>,
) => {
  const table = TABLES[name];
  const parts = new Map(partsOf(db, name, receiptId).map((part) => [part.id, part]));
  const removed = new Set(remove);
  checkChanges(name, receiptId, parts, entries, removed);

  if (removed.size > 0) {
    db.delete(table)
      .where(inArray(table.id, [...removed]))
      .run();
  }
  let order = [...parts.keys()].filter((id) => !removed.has(id));
  for (const { id: given, before, ...fields } of entries) {
    const id = given ?? newId();
    if (given === undefined || before !== undefined) {
      order = reorder(order, id, before);
    }
    const part = { id, receiptId, position: order.indexOf(id) + 1 };
    if (given === undefined) {
      insert(part, fields);
    } else if (Object.keys(fields).length > 0) {
      change(part, fields);
    }
  }
  for (const { id, position } of partsOf(db, name, receiptId)) {
    const place = order.indexOf(id) + 1;
    if (place !== position) {
      changeRow(db, table, id, { position: place });
    }
  }
};
