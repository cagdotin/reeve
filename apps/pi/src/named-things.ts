// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { CannotNameError } from "./cannot-name.ts";
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import type { OperationInput } from "./policy.ts";

export type Kind =
  | "account"
  | "alias"
  | "bank account"
  | "bank connection"
  | "book"
  | "category"
  | "custom report"
  | "dashboard"
  | "item category"
  | "payee"
  | "product"
  | "receipt"
  | "receipt adjustment"
  | "receipt line"
  | "receipt photo"
  | "rule"
  | "saved report"
  | "schedule"
  | "tag"
  | "transaction"
  | "widget";

export type JsonObject = Readonly<Record<string, JsonValue>>;

export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  value instanceof Object && !Array.isArray(value);

export const objectsIn = (value: JsonValue): readonly JsonObject[] => {
  if (Array.isArray(value)) {
    return value.flatMap((each) => objectsIn(each));
  }
  return isObject(value) ? [value, ...Object.values(value).flatMap((each) => objectsIn(each))] : [];
};

const LONGEST = 300;

// oxlint-disable-next-line no-control-regex -- control characters are exactly what a person must not be shown.
const NOT_ONE_LINE = /[\s\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069]+/gu;

export const oneLine = (text: string, longest = LONGEST) => {
  const line = text.replaceAll(NOT_ONE_LINE, " ").trim();
  return line.length > longest ? `${line.slice(0, longest)}…` : line;
};

export const money = (cents: JsonValue | undefined) => (Number(cents ?? 0) / 100).toFixed(2);

interface Reader {
  readonly operation: string;
  readonly input?: OperationInput;
}

const EVERY_ROW = 1_000_000;

const SINGLE_READERS = {
  receipt: "get_receipt",
  "receipt photo": "get_receipt_photo",
  transaction: "get_transaction",
} as const;

export type Single = keyof typeof SINGLE_READERS;

const PARTS = {
  alias: { operation: "get_product", list: "aliases", input: { limit: 0 } },
  "receipt adjustment": { operation: "get_receipt", list: "adjustments", input: {} },
  "receipt line": { operation: "get_receipt", list: "lines", input: {} },
} as const;

export type Part = keyof typeof PARTS;

type Listed = Exclude<Kind, Single | Part>;

export const isSingle = (kind: Kind): kind is Single => kind in SINGLE_READERS;

export const isPart = (kind: Kind): kind is Part => kind in PARTS;

const READERS: Readonly<Record<Listed, Reader>> = {
  account: { operation: "list_accounts", input: { closed: true } },
  "bank account": { operation: "bank_status" },
  "bank connection": { operation: "bank_status" },
  book: { operation: "list_books" },
  category: { operation: "list_categories" },
  "custom report": { operation: "list_custom_reports" },
  dashboard: { operation: "list_dashboard_pages" },
  "item category": { operation: "list_item_categories" },
  payee: { operation: "list_payees" },
  product: { operation: "list_products", input: { archived: true, limit: EVERY_ROW } },
  rule: { operation: "list_rules" },
  "saved report": { operation: "list_saved_reports" },
  schedule: { operation: "list_schedules" },
  tag: { operation: "list_tags" },
  widget: { operation: "list_dashboard_pages" },
};

export type Read = (operation: string, input: OperationInput) => Promise<JsonValue>;

const TITLES = ["name", "tag", "bank", "iban", "payee", "type"] as const;

const titleOf = (found: JsonObject) => {
  const title = TITLES.map((field) => found[field]).find(
    (value) => value !== undefined && value !== null && value !== "",
  );
  return title === undefined ? undefined : oneLine(String(title));
};

const cannotName = (kind: Kind, id: string) =>
  new CannotNameError(`there is no ${kind} ${JSON.stringify(oneLine(id))} in this book`);

export class NamedThings {
  readonly #read: Read;
  readonly #book: string | null;
  readonly #whole: string | null;
  readonly #lists = new Map<string, Promise<readonly JsonObject[]>>();
  readonly #wholes = new Map<string, Promise<JsonValue>>();

  constructor(read: Read, book: string | null, whole: string | null) {
    this.#read = read;
    this.#book = book;
    this.#whole = whole;
  }

  async #part(kind: Part, id: string): Promise<JsonObject> {
    const { input, list, operation } = PARTS[kind];
    const reading =
      this.#wholes.get(operation) ??
      this.#read(operation, { ...input, book: this.#book, id: this.#whole });
    this.#wholes.set(operation, reading);
    const whole = await reading.catch(() => null);
    const parts = isObject(whole) ? whole[list] : null;
    const found = Array.isArray(parts)
      ? parts.filter((part) => isObject(part)).find((part) => part.id === id)
      : undefined;
    if (found === undefined) {
      throw cannotName(kind, id);
    }
    return found;
  }

  async #single(kind: Single, id: string): Promise<JsonObject> {
    try {
      const found = await this.#read(SINGLE_READERS[kind], { book: this.#book, id });
      if (isObject(found)) {
        return found;
      }
    } catch {
      throw cannotName(kind, id);
    }
    throw cannotName(kind, id);
  }

  async #objects(operation: string, input: OperationInput) {
    return objectsIn(await this.#read(operation, input));
  }

  async #listed(kind: Listed) {
    const { operation, input } = READERS[kind];
    const known = this.#lists.get(operation);
    if (known !== undefined) {
      return await known;
    }
    const inBook: OperationInput =
      kind === "book" || this.#book === null ? {} : { book: this.#book };
    const reading = this.#objects(operation, { ...inBook, ...input });
    this.#lists.set(operation, reading);
    return await reading;
  }

  async lookUp(kind: Kind, id: string): Promise<JsonObject> {
    if (isSingle(kind)) {
      return await this.#single(kind, id);
    }
    if (isPart(kind)) {
      return await this.#part(kind, id);
    }
    const listed = await this.#listed(kind);
    const found = listed.find((each) => each.id === id);
    if (found === undefined) {
      throw cannotName(kind, id);
    }
    return found;
  }

  async all(kind: Listed) {
    return await this.#listed(kind);
  }

  async name(kind: Exclude<Listed, "rule">, id: string) {
    const name = titleOf(await this.lookUp(kind, id));
    if (name === undefined) {
      throw cannotName(kind, id);
    }
    return name;
  }
}
