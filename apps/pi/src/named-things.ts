// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { CannotNameError } from "./cannot-name.ts";
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import type { OperationInput } from "./policy.ts";

export type Kind =
  | "account"
  | "bank account"
  | "bank connection"
  | "book"
  | "category"
  | "custom report"
  | "dashboard"
  | "payee"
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

const READERS: Readonly<Record<Exclude<Kind, "transaction">, Reader>> = {
  account: { operation: "list_accounts", input: { closed: true } },
  "bank account": { operation: "bank_status" },
  "bank connection": { operation: "bank_status" },
  book: { operation: "list_books" },
  category: { operation: "list_categories" },
  "custom report": { operation: "list_custom_reports" },
  dashboard: { operation: "list_dashboard_pages" },
  payee: { operation: "list_payees" },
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
  readonly #lists = new Map<string, Promise<readonly JsonObject[]>>();

  constructor(read: Read, book: string | null) {
    this.#read = read;
    this.#book = book;
  }

  async #transaction(id: string): Promise<JsonObject> {
    try {
      const found = await this.#read("get_transaction", { book: this.#book, id });
      if (isObject(found)) {
        return found;
      }
    } catch {
      throw cannotName("transaction", id);
    }
    throw cannotName("transaction", id);
  }

  async #objects(operation: string, input: OperationInput) {
    return objectsIn(await this.#read(operation, input));
  }

  async #listed(kind: Exclude<Kind, "transaction">) {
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
    if (kind === "transaction") {
      return await this.#transaction(id);
    }
    const listed = await this.#listed(kind);
    const found = listed.find((each) => each.id === id);
    if (found === undefined) {
      throw cannotName(kind, id);
    }
    return found;
  }

  async all(kind: Exclude<Kind, "transaction">) {
    return await this.#listed(kind);
  }

  async name(kind: Exclude<Kind, "transaction" | "rule">, id: string) {
    const name = titleOf(await this.lookUp(kind, id));
    if (name === undefined) {
      throw cannotName(kind, id);
    }
    return name;
  }
}
