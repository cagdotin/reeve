import { tagsIn } from "@reeve/contract/rules";
import type { Tag } from "./types.ts";
import { eq, inArray } from "drizzle-orm";
import { Schema } from "effect";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import * as t from "../db/schema.ts";

const TaggedNote = rowReader(Schema.Struct({ id: Schema.String, notes: Schema.String }));

export const extractTags = (text: string): string[] => [...new Set(tagsIn(text))];

export const renameTagInNotes = (notes: string, from: string, to: string): string =>
  notes.replaceAll(
    new RegExp(`(?<!#)#${from.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?=[\\s#]|$)`, "gu"),
    () => `#${to}`,
  );

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const taggedNotes = (book: Book) =>
  TaggedNote.all(book.client.prepare("SELECT id, notes FROM transactions WHERE notes LIKE '%#%'"));

const usage = (book: Book): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const { notes } of taggedNotes(book)) {
    for (const tag of extractTags(notes)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return counts;
};

export const listTags = (book: Book): Tag[] => {
  const counts = usage(book);

  return book.db
    .select()
    .from(t.tags)
    .all()
    .map((row) => ({ ...row, count: counts.get(row.tag) ?? 0 }))
    .toSorted((a, b) => collator.compare(a.tag, b.tag));
};

const tagOf = (book: Book, id: string): Tag => {
  const found = listTags(book).find((tag) => tag.id === id);

  return found ?? notFound("tag", id);
};

const validName = (name: string): string => {
  const trimmed = name.trim();

  return /^[^#\s]+$/u.test(trimmed) ? trimmed : invalid("Invalid tag name");
};

export const createTag = (
  book: Book,
  input: { tag: string; color?: string | null; description?: string | null },
): Tag => {
  const tag = validName(input.tag);
  const existing = book.db.select().from(t.tags).where(eq(t.tags.tag, tag)).get();

  const values = {
    color: input.color === undefined || input.color === null ? null : input.color.trim(),
    description: input.description ?? null,
  };

  if (existing !== undefined) {
    book.db.update(t.tags).set(values).where(eq(t.tags.id, existing.id)).run();

    return tagOf(book, existing.id);
  }

  const id = newId();
  book.db
    .insert(t.tags)
    .values({ id, tag, ...values })
    .run();

  return tagOf(book, id);
};

export const updateTag = (
  book: Book,
  input: {
    id: string;
    tag?: string;
    color?: string | null;
    description?: string | null;
    hidden?: boolean;
  },
): Tag => {
  const existing = tagOf(book, input.id);

  if (input.tag !== undefined) {
    const name = validName(input.tag);

    if (name !== existing.tag) {
      const taken = book.db.select().from(t.tags).where(eq(t.tags.tag, name)).get();

      if (taken !== undefined) {
        invalid("A tag with that name already exists");
      }

      book.db.update(t.tags).set({ tag: name }).where(eq(t.tags.id, input.id)).run();
      const update = book.client.prepare("UPDATE transactions SET notes = ? WHERE id = ?");

      for (const { id, notes } of taggedNotes(book)) {
        const renamed = renameTagInNotes(notes, existing.tag, name);

        if (renamed !== notes) {
          update.run(renamed, id);
        }
      }
    }
  }

  const { color, description, hidden } = input;

  if (color !== undefined || description !== undefined || hidden !== undefined) {
    book.db.update(t.tags).set({ color, description, hidden }).where(eq(t.tags.id, input.id)).run();
  }

  return tagOf(book, input.id);
};

export const deleteTags = (book: Book, ids: readonly string[]) => {
  if (ids.length > 0) {
    book.db
      .delete(t.tags)
      .where(inArray(t.tags.id, [...ids]))
      .run();
  }

  return { deleted: [...ids] };
};

export const discoverTags = (book: Book): Tag[] => {
  const known = new Set(
    book.db
      .select({ tag: t.tags.tag })
      .from(t.tags)
      .all()
      .map((row) => row.tag),
  );

  for (const tag of usage(book).keys()) {
    if (!known.has(tag)) {
      book.db.insert(t.tags).values({ id: newId(), tag }).run();
      known.add(tag);
    }
  }

  return listTags(book);
};
