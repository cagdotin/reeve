import { Schema, Predicate } from "effect";
import { SavedReportDefinition } from "@reeve/contract/catalog";
import type { SavedReport, SavedReportInfo } from "@reeve/contract/catalog";
import { eq } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import * as t from "../db/schema.ts";
import { DEFAULT_DEFINITION } from "./custom.ts";
import {
  frozenContent,
  parseJson,
  recordOf,
  reportLabels,
  same,
  validateDefinition,
} from "./widget-config.ts";
import type { DraftDefinition, DraftSettings } from "./widget-config.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

const decodeDefinition = Schema.decodeUnknownSync(SavedReportDefinition);

export const readableDefinition = (stored: Schema.Json): SavedReportDefinition | undefined => {
  try {
    const value = Predicate.isString(stored) ? parseJson(stored) : stored;
    const parsed = decodeDefinition(value, { onExcessProperty: "error" });
    return frozenContent(parsed.type, value) ? undefined : parsed;
  } catch {
    return undefined;
  }
};

const StoredReportSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  createdAt: Schema.Finite,
  definition: Schema.String,
});

type StoredReport = typeof StoredReportSchema.Type;

const StoredReports = rowReader(StoredReportSchema);

const isUnsupported = (definition: string): boolean => {
  try {
    const { version, type } = recordOf(parseJson(definition));
    return (
      (version !== undefined && version !== 1) ||
      (Predicate.isString(type) && !Object.hasOwn(reportLabels, type))
    );
  } catch {
    return false;
  }
};

const descriptor = (row: StoredReport): SavedReportInfo | undefined => {
  if (frozenContent("", row.definition)) {
    return undefined;
  }
  const definition = readableDefinition(row.definition);
  const { definition: raw, ...identity } = row;
  if (definition !== undefined) {
    return { ...identity, definition };
  }
  return { ...identity, availability: isUnsupported(raw) ? "unsupported" : "invalid-config" };
};

export const savedReportInfo = (book: Book, id: string): SavedReportInfo => {
  const row = StoredReports.get(
    book.client.prepare(
      "SELECT id, name, created_at AS createdAt, definition FROM custom_reports WHERE id = ?",
    ),
    id,
  );
  const info = row === undefined ? undefined : descriptor(row);
  return info ?? notFound("saved report", id);
};

export const savedReportOf = (book: Book, id: string): SavedReport => {
  const info = savedReportInfo(book, id);
  return "definition" in info ? info : invalid("Saved report is unavailable");
};

export const listSavedReports = (book: Book): SavedReportInfo[] =>
  StoredReports.all(
    book.client.prepare("SELECT id, name, created_at AS createdAt, definition FROM custom_reports"),
  )
    .flatMap((row) => {
      const info = descriptor(row);
      return info === undefined ? [] : [info];
    })
    .toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

const checkedName = (book: Book, value: string, id?: string): string => {
  const name = value.trim();
  if (name === "") {
    invalid("A report needs a name");
  }
  const taken = book.db
    .select({ id: t.customReports.id, name: t.customReports.name })
    .from(t.customReports)
    .all()
    .some((row) => row.id !== id && row.name.trim() === name);
  if (taken) {
    invalid(`There is already a report named ${name}`);
  }
  return name;
};

export const completeDefinition = (book: Book, draft: DraftDefinition): SavedReportDefinition => {
  const definition = validateDefinition(book, draft);
  return definition.type === "custom"
    ? { ...definition, settings: { ...DEFAULT_DEFINITION(), ...definition.settings } }
    : definition;
};

export const createSavedReport = (
  book: Book,
  input: { name: string; definition: SavedReportDefinition },
): SavedReport => {
  const name = checkedName(book, input.name);
  const definition = completeDefinition(book, input.definition);
  const id = newId();
  book.db.insert(t.customReports).values({ id, name, definition, createdAt: nowMillis() }).run();
  return savedReportOf(book, id);
};

export const updateSavedReport = (
  book: Book,
  input: {
    id: string;
    name?: string;
    settings?: DraftSettings;
    scope?: SavedReportDefinition["scope"];
  },
): SavedReport => {
  const current = savedReportOf(book, input.id);
  const name = input.name === undefined ? current.name : checkedName(book, input.name, input.id);
  const definition = validateDefinition(book, {
    ...current.definition,
    settings: input.settings ?? current.definition.settings,
    scope: input.scope ?? current.definition.scope,
  });

  if (name !== current.name || !same(definition, current.definition)) {
    changeRow(book.db, t.customReports, input.id, { name, definition });
  }
  return savedReportOf(book, input.id);
};

export const duplicateSavedReport = (
  book: Book,
  input: BookInput<"duplicate_saved_report">,
): SavedReport =>
  createSavedReport(book, {
    name: input.name,
    definition: savedReportOf(book, input.id).definition,
  });

export const deleteSavedReport = (book: Book, id: string) => {
  savedReportInfo(book, id);
  book.db.delete(t.customReports).where(eq(t.customReports.id, id)).run();
  return { deleted: id };
};
