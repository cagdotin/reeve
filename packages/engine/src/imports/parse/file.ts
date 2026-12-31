import type { ImportFileType } from "../types.ts";
import { parse as csv2json } from "csv-parse/sync";
import { invalid } from "../../book.ts";
import { looselyParseAmount, ofxAmountReader } from "../amounts.ts";
import type { RawRow } from "../fields.ts";
import { decodeXmlBytes, xmlCamt2json } from "./camt.ts";
import { decodeOfxBytes, ofx2json } from "./ofx.ts";
import { qif2json } from "./qif.ts";
import { filled } from "../filled.ts";
import type { XmlValue } from "./xml.ts";

export interface ParseOptions {
  readonly hasHeaderRow?: boolean;
  readonly delimiter?: string;
  readonly encoding?: string;
  readonly skipStartLines?: number;
  readonly skipEndLines?: number;
  readonly fallbackMissingPayeeToMemo?: boolean;
  readonly swapPayeeAndMemo?: boolean;
  readonly importNotes?: boolean;
}

export type FileContent = { readonly text: string } | { readonly bytes: Uint8Array };

const TYPE_OF_EXTENSION = new Map<string, ImportFileType>([
  ["csv", "csv"],
  ["tsv", "csv"],
  ["ofx", "ofx"],
  ["qfx", "ofx"],
  ["qif", "qif"],
  ["xml", "camt"],
]);

export const fileTypeOf = (name: string): ImportFileType | undefined => {
  const extension = /\.(?<extension>[^.]*)$/u.exec(name)?.groups?.extension?.toLowerCase();
  return extension === undefined ? undefined : TYPE_OF_EXTENSION.get(extension);
};

const failed = (message: string): never => invalid(`Failed parsing: ${message}`);

const errorMessage = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const decodeCsvBytes = (bytes: Uint8Array, encoding = "auto"): string => {
  if (encoding !== "auto") {
    return new TextDecoder(encoding).decode(bytes);
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  return new TextDecoder("utf-8").decode(bytes);
};

const textOf = (content: FileContent, decode: (bytes: Uint8Array) => string) =>
  "text" in content ? content.text : decode(content.bytes);

const parseCsv = (content: FileContent, options: ParseOptions): RawRow[] => {
  let text: string;
  try {
    text = textOf(content, (bytes) => decodeCsvBytes(bytes, options.encoding));
  } catch (error) {
    return failed(errorMessage(error));
  }
  const skipStart = Math.max(0, options.skipStartLines ?? 0);
  const skipEnd = Math.max(0, options.skipEndLines ?? 0);
  if (skipStart > 0 || skipEnd > 0) {
    const lines = text.split(/\r?\n/u);
    if (skipStart + skipEnd >= lines.length) {
      invalid("Cannot skip more lines than exist in the file");
    }
    text = lines.slice(skipStart, skipEnd > 0 ? lines.length - skipEnd : lines.length).join("\r\n");
  }

  const layout = {
    bom: true,
    delimiter: filled(options.delimiter) ?? ",",
    quote: '"',
    trim: true,
    relax_column_count: true,
    skip_empty_lines: true,
  };

  try {
    return (options.hasHeaderRow ?? true)
      ? csv2json<Record<string, string>>(text, { ...layout, columns: true })
      : csv2json(text, layout).map((cells) => Object.fromEntries(cells.entries()));
  } catch (error) {
    return failed(errorMessage(error));
  }
};

type Text = XmlValue | null | undefined;

const payeeAndNotes = (
  payee: Text,
  memo: Text,
  swap: boolean,
  fallback: boolean,
  importNotes: boolean,
) => {
  const payeeSource = filled(swap ? memo : payee);
  const memoSource = filled(swap ? payee : memo);
  const fallbackUsed = payeeSource === null && fallback;
  const name = fallbackUsed ? memoSource : payeeSource;
  return {
    payee_name: name,
    imported_payee: name,
    notes: importNotes && !fallbackUsed ? memoSource : null,
  };
};

const readAmount = (text: string | undefined, read: (text: string) => number | null) => {
  const amount = text === undefined ? null : read(text);
  return amount === null
    ? { amount, unreadable: `Unable to read the amount ${filled(text?.trim()) ?? "(empty)"}` }
    : { amount };
};

const parseQif = (content: FileContent, options: ParseOptions): RawRow[] => {
  let data: ReturnType<typeof qif2json>;
  try {
    data = qif2json(textOf(content, (bytes) => new TextDecoder("utf-8").decode(bytes)));
  } catch {
    return invalid("Failed parsing: doesn't look like a valid QIF file.");
  }
  const swap = options.swapPayeeAndMemo === true;
  return data.transactions
    .filter((trans) => Object.keys(trans).length > 0)
    .map((trans) => ({
      ...readAmount(trans.amount, looselyParseAmount),
      date: trans.date,
      ...payeeAndNotes(trans.payee, trans.memo, swap, swap, options.importNotes ?? true),
      category: filled(trans.subcategory) ?? filled(trans.category),
    }));
};

const parseOfx = (content: FileContent, options: ParseOptions): RawRow[] => {
  let data: ReturnType<typeof ofx2json>;
  try {
    data = ofx2json(textOf(content, decodeOfxBytes));
  } catch (error) {
    return invalid(`Failed importing file: ${errorMessage(error)}`);
  }

  const readOfxAmount = ofxAmountReader([
    ...data.balances,
    ...data.transactions.flatMap(({ amount }) => amount ?? []),
  ]);
  return data.transactions.map((trans) => ({
    ...readAmount(trans.amount, readOfxAmount),
    imported_id: trans.fitId ?? null,
    date: trans.date,
    ...payeeAndNotes(
      trans.name,
      trans.memo,
      options.swapPayeeAndMemo === true,
      options.fallbackMissingPayeeToMemo ?? true,
      options.importNotes ?? true,
    ),
  }));
};

const parseCamt = (content: FileContent, options: ParseOptions): RawRow[] => {
  let data: ReturnType<typeof xmlCamt2json>;
  try {
    data = xmlCamt2json(textOf(content, decodeXmlBytes));
  } catch (error) {
    return invalid(`Failed importing file: ${errorMessage(error)}`);
  }
  const swap = options.swapPayeeAndMemo === true;
  return data.map((trans) => ({
    ...trans,
    ...payeeAndNotes(trans.payee_name, trans.notes, swap, swap, options.importNotes ?? true),
  }));
};

const PARSERS: Readonly<
  Record<ImportFileType, (content: FileContent, options: ParseOptions) => RawRow[]>
> = { csv: parseCsv, qif: parseQif, ofx: parseOfx, camt: parseCamt };

export const parseFile = (
  type: ImportFileType,
  content: FileContent,
  options: ParseOptions = {},
): RawRow[] => PARSERS[type](content, options);
