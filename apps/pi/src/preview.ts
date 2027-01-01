// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { Context, JsonValue, SessionId } from "@earendil-works/pi-roam/v1";
import type { AgentCalls } from "./agent-calls.ts";
import type { OperationInput } from "./policy.ts";

const NAMED_IN = [
  "list_accounts",
  "list_categories",
  "list_payees",
  "list_rules",
  "list_schedules",
  "list_tags",
  "list_dashboard_pages",
  "list_saved_reports",
  "list_custom_reports",
] as const;

const TRANSACTIONS = /transaction|make_transfer/u;

const MOST_LISTED = 20;

const LONGEST = 400;

type JsonObject = Readonly<Record<string, JsonValue>>;

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  value instanceof Object && !Array.isArray(value);

const objectsIn = (value: JsonValue): readonly JsonObject[] => {
  if (Array.isArray(value)) {
    return value.flatMap(objectsIn);
  }
  return isObject(value) ? [value, ...Object.values(value).flatMap(objectsIn)] : [];
};

const textsIn = (value: JsonValue): readonly string[] => {
  if (Array.isArray(value)) {
    return value.flatMap(textsIn);
  }
  if (isObject(value)) {
    return Object.values(value).flatMap(textsIn);
  }
  return value === null || value === true || value === false ? [] : [String(value)];
};

const short = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);

const titleOf = (operation: string) => {
  const words = operation.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

const amountOf = (value: JsonValue | undefined) => (Number(value ?? 0) / 100).toFixed(2);

const transactionLine = (transaction: JsonObject, names: ReadonlyMap<string, string>) => {
  const payee = transaction.payee ?? "no payee";
  const postings = objectsIn(transaction.postings ?? []);
  const sides = postings.flatMap(({ accountId, amount }) => {
    const account = names.get(String(accountId));
    return account === undefined ? [] : [`${account} ${amountOf(amount)}`];
  });
  return [transaction.date, payee, sides.join(", ")].map(String).join(" · ");
};

export const previewOf = async (
  calls: AgentCalls,
  name: string,
  input: OperationInput,
  session: SessionId,
  ctx: Context,
): Promise<readonly string[]> => {
  const operation = calls.operation(name);
  if (operation === undefined) {
    return [titleOf(name)];
  }
  const names = new Map<string, string>();
  const read = async (reader: string, asked: OperationInput) => {
    const source = calls.operation(reader);
    try {
      return source === undefined ? null : await calls.send(source, asked, session, ctx);
    } catch {
      return null;
    }
  };
  const { book } = input;
  if (operation.inBook && book !== undefined) {
    const lists = await Promise.all(NAMED_IN.map(async (reader) => await read(reader, { book })));
    for (const each of lists.flatMap(objectsIn)) {
      if (each.id !== undefined && each.name !== undefined) {
        names.set(String(each.id), String(each.name));
      }
    }
  }
  const fields = Object.entries(input).filter(([field]) => field !== "book");
  const unnamed = TRANSACTIONS.test(name)
    ? fields.flatMap(([, value]) => textsIn(value)).filter((text) => !names.has(text))
    : [];
  const listed = await Promise.all(
    unnamed.slice(0, MOST_LISTED).map(async (id) => {
      const found = await read("get_transaction", { book: book ?? "", id });
      return isObject(found) ? [[id, transactionLine(found, names)] as const] : [];
    }),
  );
  for (const [id, line] of listed.flat()) {
    names.set(id, line);
  }
  const labelled = fields.flatMap(([field, value]) => {
    const texts = textsIn(value).map((text) => names.get(text) ?? text);
    const shown = texts.slice(0, MOST_LISTED).map(short);
    const more = texts.length > MOST_LISTED ? [`and ${texts.length - MOST_LISTED} more`] : [];
    return Array.isArray(value) && texts.length > 1
      ? [`${field} (${texts.length}):`, ...[...shown, ...more].map((text) => `  ${text}`)]
      : [`${field}: ${value === null || texts.length === 0 ? String(value) : shown.join(", ")}`];
  });
  return [titleOf(name), ...labelled];
};
