import { ImportDateFormat } from "@reeve/contract/catalog";
import type { ImportPreview, ImportStatus } from "@reeve/contract/catalog";
import { Schema } from "effect";

export const NO_COLUMN = "__none__";

const ImportFieldSchema = Schema.Literals([
  "dateField",
  "payeeField",
  "notesField",
  "amountField",
  "inflowField",
  "outflowField",
  "categoryField",
]);

type ImportField = typeof ImportFieldSchema.Type;

export const IMPORT_FIELDS: readonly {
  readonly field: ImportField;
  readonly label: string;
  readonly detected: keyof NonNullable<ImportPreview["mapping"]>;
}[] = [
  { field: "dateField", label: "Date", detected: "date" },
  { field: "payeeField", label: "Payee", detected: "payee" },
  { field: "notesField", label: "Notes", detected: "notes" },
  { field: "amountField", label: "Amount", detected: "amount" },
  { field: "inflowField", label: "Inflow", detected: "inflow" },
  { field: "outflowField", label: "Outflow", detected: "outflow" },
  { field: "categoryField", label: "Category", detected: "category" },
];

export const ImportOptionsSchema = Schema.Struct({
  dateField: Schema.optionalKey(Schema.String),
  payeeField: Schema.optionalKey(Schema.String),
  notesField: Schema.optionalKey(Schema.String),
  amountField: Schema.optionalKey(Schema.String),
  inflowField: Schema.optionalKey(Schema.String),
  outflowField: Schema.optionalKey(Schema.String),
  categoryField: Schema.optionalKey(Schema.String),
  dateFormat: Schema.optionalKey(ImportDateFormat),
  hasHeaderRow: Schema.optionalKey(Schema.Boolean),
  flipAmount: Schema.optionalKey(Schema.Boolean),
});

export type ImportOptions = typeof ImportOptionsSchema.Type;

export const withColumn = (
  options: ImportOptions,
  field: ImportField,
  column: string,
): ImportOptions => {
  const { [field]: _replaced, ...rest } = options;
  return column === NO_COLUMN ? rest : { ...rest, [field]: column };
};

export const columnOf = (
  options: ImportOptions,
  { mapping }: ImportPreview,
  { detected, field }: (typeof IMPORT_FIELDS)[number],
): string => options[field] ?? mapping?.[detected] ?? NO_COLUMN;

const DATE_ORDERS: readonly ImportDateFormat[] = ImportDateFormat.literals;

export const dateOrders = ({ dateFormatChoices }: ImportPreview) =>
  (dateFormatChoices.length === 0 ? DATE_ORDERS : dateFormatChoices).map((value) => ({
    value,
    label: value.toUpperCase(),
  }));

export const hasDateOrder = ({ dateFormat, dateFormatChoices }: ImportPreview): boolean =>
  dateFormat !== null || dateFormatChoices.length > 0;

export const STATUS: Readonly<
  Record<
    ImportStatus,
    { readonly label: string; readonly variant: "info" | "secondary" | "success" | "warning" }
  >
> = {
  new: { label: "New", variant: "success" },
  update: { label: "Matches", variant: "info" },
  duplicate: { label: "Already there", variant: "secondary" },
  skipped: { label: "Skipped", variant: "secondary" },
  dismissed: { label: "Deleted before", variant: "secondary" },
  conflict: { label: "Changed at the bank", variant: "warning" },
};

export const duplicatesIn = ({ rows }: ImportPreview): readonly number[] =>
  rows.flatMap(({ index, status }) => (status === "duplicate" ? [index] : []));

export const rowsToImport = ({ rows }: ImportPreview, skipped: readonly number[]) =>
  rows.map(
    ({ amount, category, cleared, date, importedId, importedPayee, index, notes, payee }) => ({
      date,
      amount,
      payee,
      importedPayee,
      notes,
      category,
      importedId,
      cleared,
      skip: skipped.includes(index),
    }),
  );

export const importedToast = (added: number, updated: number, warning: string | null) => {
  const title = `Imported ${added} new, updated ${updated}`;
  return warning === null
    ? { type: "success" as const, title }
    : { type: "warning" as const, title, description: warning };
};

const NAMED_ERRORS = 3;

export const errorWords = ({ errors }: ImportPreview): string | null =>
  errors.length === 0
    ? null
    : `${errors.length} rows could not be read: ${errors
        .slice(0, NAMED_ERRORS)
        .map(({ index, message }) => `row ${index + 1}: ${message}`)
        .join("; ")}`;
