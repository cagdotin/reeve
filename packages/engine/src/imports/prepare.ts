import { Predicate } from "effect";
import type { ImportDateFormat, ImportFileType, ImportMapping } from "./types.ts";
import { and, isNull, or, eq } from "drizzle-orm";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import { readFileSync } from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import nodePath from "node:path";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import * as t from "../db/schema.ts";
import {
  amountToInteger,
  applyFieldMappings,
  initialDateFormat,
  initialMapping,
  parseAmountFields,
  parseDate,
} from "./fields.ts";
import type { AmountOptions, RawCell, RawRow } from "./fields.ts";
import { fileTypeOf, parseFile } from "./parse/file.ts";
import type { FileContent, ParseOptions } from "./parse/file.ts";
import { filled } from "./filled.ts";
import { payeeFromText } from "./payee-text.ts";

export interface FileInput {
  readonly path?: string;
  readonly content?: string;
  readonly fileName?: string;
  readonly fileType?: ImportFileType;
  readonly encoding?: string;
  readonly delimiter?: string;
  readonly hasHeaderRow?: boolean;
  readonly skipStartLines?: number;
  readonly skipEndLines?: number;
  readonly dateField?: string;
  readonly payeeField?: string;
  readonly notesField?: string;
  readonly amountField?: string;
  readonly inflowField?: string;
  readonly outflowField?: string;
  readonly categoryField?: string;
  readonly inOutField?: string;
  readonly outValue?: string;
  readonly dateFormat?: ImportDateFormat;
  readonly flipAmount?: boolean;
  readonly multiplier?: number;
  readonly importNotes?: boolean;
  readonly fallbackMissingPayeeToMemo?: boolean;
  readonly swapPayeeAndMemo?: boolean;
  readonly startDate?: string;
  readonly cleared?: boolean;
  readonly derivePayees?: boolean;
}

export interface PreparedRow {
  readonly index: number;
  readonly date: string;
  readonly amount: number;
  readonly payee: string | null;
  readonly importedPayee: string | null;
  readonly notes: string | null;
  readonly category: string | null;
  readonly categoryName: string | null;
  readonly importedId: string | null;
  readonly cleared: boolean;
  readonly skip?: boolean;
  readonly forceAdd?: boolean;
}

export interface Prepared {
  readonly fileType: ImportFileType;
  readonly columns: string[];
  readonly mapping: ImportMapping | null;
  readonly dateFormat: ImportDateFormat | null;
  readonly rows: PreparedRow[];
  readonly errors: { readonly index: number; readonly message: string }[];
}

export const hasFile = (input: FileInput) =>
  input.path !== undefined || input.content !== undefined;

interface NamedContent {
  readonly content: FileContent;
  readonly name: string;
}

const readContent = (input: FileInput): NamedContent => {
  if (input.path !== undefined) {
    const file = nodePath.resolve(input.path);
    let bytes: Uint8Array;

    try {
      bytes = readFileSync(file);
    } catch {
      return invalid(`Cannot read the file ${file}`);
    }

    return { content: { bytes }, name: input.fileName ?? file };
  }

  if (input.content !== undefined) {
    return { content: { text: input.content }, name: input.fileName ?? "" };
  }

  return invalid("Give the file's path or its content");
};

const text = (value: RawCell): string | null => {
  if (Predicate.isString(value)) {
    return value;
  }

  if (Predicate.isNumber(value)) {
    return String(value);
  }

  return null;
};

const nonEmpty = (value: RawCell): string | null => filled(text(value));

const categoryNamed = (book: Book) => {
  const categories = book.db
    .select({ id: t.accounts.id, name: t.accounts.name })
    .from(t.accounts)
    .where(
      and(
        or(eq(t.accounts.type, "expense"), eq(t.accounts.type, "income")),
        isNull(t.accounts.system),
      ),
    )
    .orderBy(t.accounts.sortOrder)
    .all();

  return (name: string | null) =>
    name === null ? null : (categories.find((category) => category.name === name)?.id ?? null);
};

const derivedPayee = (filed: string | null): string | null => {
  const trimmed = filed?.trim();

  if (trimmed === undefined || trimmed === "") {
    return null;
  }

  const payee = payeeFromText(trimmed, null);

  return payee === trimmed ? null : payee;
};

const mappingOf = (input: FileInput, rows: readonly RawRow[]): ImportMapping => {
  const guessed = initialMapping(rows);
  const split = input.inflowField !== undefined || input.outflowField !== undefined;

  return {
    date: input.dateField ?? guessed.date,
    payee: input.payeeField ?? guessed.payee,
    notes: input.notesField ?? guessed.notes,
    amount: input.amountField ?? (split ? null : guessed.amount),
    inflow: input.inflowField ?? null,
    outflow: input.outflowField ?? null,
    inOut: input.inOutField ?? guessed.inOut,
    category: input.categoryField ?? guessed.category,
  };
};

const parseOptionsOf = (input: FileInput, name: string): ParseOptions => ({
  hasHeaderRow: input.hasHeaderRow ?? true,
  delimiter: input.delimiter ?? (name.toLowerCase().endsWith(".tsv") ? "\t" : ","),
  ...(input.encoding !== undefined && { encoding: input.encoding }),
  ...(input.skipStartLines !== undefined && { skipStartLines: input.skipStartLines }),
  ...(input.skipEndLines !== undefined && { skipEndLines: input.skipEndLines }),
  fallbackMissingPayeeToMemo: input.fallbackMissingPayeeToMemo ?? true,
  swapPayeeAndMemo: input.swapPayeeAndMemo ?? false,
  importNotes: input.importNotes ?? true,
});

const dateFieldOf = (fileType: ImportFileType, mapping: ImportMapping | null) => {
  if (mapping !== null) {
    return { column: mapping.date };
  }

  return fileType === "qif" ? { column: "date" } : null;
};

const amountOptionsOf = (input: FileInput, mapping: ImportMapping | null): AmountOptions => ({
  splitMode: mapping !== null && (mapping.inflow !== null || mapping.outflow !== null),
  inOutMode: mapping !== null && input.outValue !== undefined,
  outValue: input.outValue ?? "",
  flipAmount: input.flipAmount ?? false,
  multiplier: input.multiplier ?? 1,
});

const rowPreparer = (book: Book, input: FileInput, mapping: ImportMapping | null) => {
  const amountOptions = amountOptionsOf(input, mapping);
  const findCategory = categoryNamed(book);
  const importNotes = input.importNotes ?? true;
  const derivePayees = input.derivePayees ?? true;

  return (cells: RawRow, index: number, date: string): PreparedRow => {
    const categoryName = nonEmpty(cells.category);
    const filed = text(cells.payee_name);
    const derived = derivePayees ? derivedPayee(filed) : null;

    return {
      index,
      date,
      amount: amountToInteger(parseAmountFields(cells, amountOptions)),
      payee: derived ?? filed,
      importedPayee: derived ?? text(cells.imported_payee),
      notes: importNotes ? (nonEmpty(cells.notes) ?? (derived === null ? null : filed)) : null,
      category: findCategory(categoryName),
      categoryName,
      importedId: nonEmpty(cells.imported_id),
      cleared: input.cleared ?? true,
    };
  };
};

const latestFirst = (a: PreparedRow, b: PreparedRow) => {
  if (a.date < b.date) {
    return 1;
  }

  return a.date === b.date ? 0 : -1;
};

export const prepareFile = (book: Book, input: FileInput): Prepared => {
  const { content, name } = readContent(input);
  const fileType = input.fileType ?? fileTypeOf(name) ?? invalid("Invalid file type");
  const raw = parseFile(fileType, content, parseOptionsOf(input, name));
  const mapping = fileType === "csv" ? mappingOf(input, raw) : null;
  const dateField = dateFieldOf(fileType, mapping);

  const dateFormat =
    dateField === null ? null : (input.dateFormat ?? initialDateFormat(raw, dateField.column));

  const preparedRow = rowPreparer(book, input, mapping);
  const rows: PreparedRow[] = [];
  const errors: { index: number; message: string }[] = [];

  for (const [index, row] of raw.entries()) {
    const cells = mapping === null ? row : applyFieldMappings(row, mapping);
    const date = dateFormat === null ? text(cells.date) : parseDate(cells.date, dateFormat);

    if (date === null) {
      errors.push({
        index,
        message: `Unable to parse date ${nonEmpty(cells.date) ?? "(empty)"} with given date format`,
      });
    } else if (input.startDate === undefined || date >= input.startDate) {
      rows.push(preparedRow(cells, index, date));
    }
  }

  return {
    fileType,
    columns: mapping !== null && raw[0] !== undefined ? Object.keys(raw[0]) : [],
    mapping,
    dateFormat,
    rows: rows.toSorted(latestFirst),
    errors,
  };
};
