// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { Context, JsonValue, SessionId } from "@earendil-works/pi-roam/v1";
import type { AgentCalls } from "./agent-calls.ts";
import type { ChangePreview } from "./contract.ts";
import { CannotNameError } from "./cannot-name.ts";
import { isObject, money, NamedThings, objectsIn, oneLine } from "./named-things.ts";
import type { JsonObject, Kind, Read } from "./named-things.ts";
import type { OperationInput } from "./policy.ts";
import { actionsInWords, conditionsInWords, ruleInWords } from "./rule-words.ts";

const TRANSACTION = { id: "transaction", ids: "transaction" } as const;

type Refers = Readonly<Record<string, Kind>>;

const REFERENCES = {
  apply_rules: { rule: "rule", ids: "transaction", account: "account" },
  delete_account: { id: "account" },
  delete_book: { id: "book" },
  delete_category: { id: "category", transferCategory: "category" },
  delete_category_group: { id: "category", transferCategory: "category" },
  delete_custom_report: { id: "custom report" },
  delete_dashboard_page: { id: "dashboard" },
  delete_payees: { ids: "payee" },
  delete_rules: { ids: "rule" },
  delete_saved_report: { id: "saved report" },
  delete_schedule: { id: "schedule" },
  delete_tags: { ids: "tag" },
  delete_transactions: TRANSACTION,
  link_bank_account: {
    connection: "bank connection",
    providerAccount: "bank account",
    account: "account",
  },
  make_transfer: { from: "transaction", to: "transaction" },
  merge_payees: { target: "payee", merge: "payee" },
  merge_transactions: { keep: "transaction", drop: "transaction" },
  preview_import: { account: "account" },
  remove_bank_connection: { id: "bank connection" },
  remove_widget: { id: "widget" },
  reset_dashboard_page: { id: "dashboard" },
  set_default_book: { id: "book" },
  sync_bank_accounts: { account: "account" },
  unlink_bank_account: { account: "account" },
} as const satisfies Readonly<Record<string, Refers>>;

export const REFERS: ReadonlyMap<string, Refers> = new Map(Object.entries<Refers>(REFERENCES));

const MOST_LISTED = 20;

const EVERY_ROW = 1_000_000;

const spaced = (name: string) =>
  name.replaceAll("_", " ").replaceAll(/(?<=[a-z])[A-Z]/gu, (letter) => ` ${letter.toLowerCase()}`);

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const AN_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

const plainWords = (value: JsonValue): string => {
  if (value === true || value === false) {
    return value ? "yes" : "no";
  }
  if (value === null || value === "") {
    return "nothing";
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "nothing" : value.map((each) => plainWords(each)).join("; ");
  }
  if (isObject(value)) {
    return Object.entries(value)
      .map(([name, each]) => `${spaced(name)}: ${plainWords(each)}`)
      .join(", ");
  }
  const text = oneLine(String(value));
  if (AN_ID.test(text)) {
    throw new CannotNameError(`${text} names nothing a person could recognize`);
  }
  return text;
};

const transactionWords = async (found: JsonObject, things: NamedThings) => {
  const postings = objectsIn(found.postings ?? []);
  const accounts = await things.all("account");
  const sides = postings.flatMap(({ accountId, amount, reconciled }) => {
    const account = accounts.find((each) => each.id === accountId);
    return account === undefined
      ? []
      : [
          `${oneLine(String(account.name))} ${money(amount)}${reconciled === true ? " (reconciled)" : ""}`,
        ];
  });
  const payee = oneLine(String(found.payee ?? "no payee"));
  const notes = found.notes ?? "";
  return [
    String(found.date),
    payee,
    sides.join(", "),
    ...(notes === "" ? [] : [JSON.stringify(oneLine(String(notes), 80))]),
  ].join(" · ");
};

const rowWords = ({ date, payee, accountName, amount }: JsonObject) =>
  [date, payee ?? "no payee", `${String(accountName)} ${money(amount)}`]
    .map((each) => oneLine(String(each)))
    .join(" · ");

const numbered = (lines: readonly string[]) => [
  ...lines.slice(0, MOST_LISTED).map((line, at) => `${at + 1}. ${line}`),
  ...(lines.length > MOST_LISTED ? [`… and ${lines.length - MOST_LISTED} more`] : []),
];

interface Said {
  readonly lines: readonly string[];
  readonly about: readonly JsonValue[];
}

const steady = ({ balance: _running, ...row }: JsonObject): JsonValue => row;

const thingWords = async (kind: Kind, id: string, things: NamedThings) => {
  if (kind === "transaction") {
    const found = await things.lookUp(kind, id);
    return { line: await transactionWords(found, things), about: found };
  }
  if (kind === "rule") {
    const found = await things.lookUp(kind, id);
    return { line: await ruleInWords(found, things), about: found };
  }
  return { line: await things.name(kind, id), about: id };
};

const fieldSaid = async (
  name: string,
  value: JsonValue,
  input: OperationInput,
  kind: Kind | undefined,
  things: NamedThings,
): Promise<Said> => {
  const label = sentence(spaced(name));
  if (kind !== undefined && value !== null) {
    const ids = (Array.isArray(value) ? value : [value]).map(String);
    const said = await Promise.all(ids.map(async (id) => await thingWords(kind, id, things)));
    const about = said.map((each) => each.about);
    const lines = said.map(({ line }) => line);
    return name === "ids"
      ? { lines: numbered(lines), about }
      : {
          lines: [`${name === "id" ? sentence(kind) : label}: ${lines.join("; ")}`],
          about,
        };
  }
  if (name === "conditions") {
    const words = await conditionsInWords(value, input.conditionsOp, things);
    return { lines: [`Only where ${words}`], about: [] };
  }
  if (name === "conditionsOp") {
    return { lines: [], about: [] };
  }
  if (name === "actions") {
    return { lines: [`What it does: ${await actionsInWords(value, things)}`], about: [] };
  }
  return { lines: [`${label}: ${plainWords(value)}`], about: [] };
};

const given = (input: Readonly<Record<string, JsonValue | undefined>>): OperationInput =>
  Object.fromEntries(
    Object.entries(input).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  );

const reachOfRules = async (
  input: OperationInput,
  things: NamedThings,
  read: Read,
): Promise<Said> => {
  const { book, account, conditions, conditionsOp, rule, actions, ids } = input;
  const rules = await things.all("rule");
  const everyRule =
    rule === undefined && actions === undefined
      ? await Promise.all(
          rules
            .filter((each) => each.actions !== undefined && each.conditions !== undefined)
            .map(async (each) => await ruleInWords(each, things)),
        )
      : [];
  const ruleLines =
    everyRule.length === 0
      ? [
          "Those without a category then get the one this book's rules give them. A transaction that becomes a transfer takes in its copy in the other account.",
        ]
      : ["It runs every rule of this book:", ...numbered(everyRule)];
  if (ids !== undefined) {
    return { lines: ruleLines, about: [...rules] };
  }
  const scope = given({ book, account, limit: EVERY_ROW });
  const matched =
    conditions === undefined && rule === undefined
      ? await read("list_transactions", scope)
      : await read("preview_rule", {
          ...scope,
          ...given(conditions === undefined ? { rule } : { conditions, conditionsOp }),
        });
  const rows = isObject(matched) && Array.isArray(matched.rows) ? matched.rows : [];
  const found = rows.filter((row) => isObject(row));
  return {
    lines: [
      ...ruleLines,
      `On ${found.length === 1 ? "1 transaction" : `${found.length} transactions`}:`,
      ...numbered(found.map(rowWords)),
    ],
    about: [...rules, ...found.map(steady)],
  };
};

const SAYS = new Map(
  Object.entries({
    redo: "Puts back the change that was undone last in this book, whoever made and undid it. reeve does not tell which change that is.",
    sync_bank_accounts: "Asks the bank for new transactions and adds them to the book.",
    begin_bank_link: "Starts a new consent at a bank, which the person then gives at the bank.",
    remove_bank_connection: "Ends the consent at the bank. Undo does not bring it back.",
    delete_book: "Deletes the whole book. Undo does not bring it back.",
  }),
);

const sealOf = async (about: JsonValue) => {
  const bytes = new TextEncoder().encode(JSON.stringify(about));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Buffer.from(digest).toString("hex");
};

export const previewOf = async (
  calls: Pick<AgentCalls, "named" | "send">,
  name: string,
  input: OperationInput,
  session: SessionId,
  ctx: Context,
): Promise<ChangePreview> => {
  const read: Read = async (reader, asked) =>
    await calls.send(calls.named(reader), asked, session, ctx);
  const { book } = input;
  const things = new NamedThings(read, book === undefined ? null : String(book));
  const refers = REFERS.get(name) ?? {};
  const inBook =
    calls.named(name).inBook && book !== undefined
      ? [`In the book ${JSON.stringify(await things.name("book", String(book)))}`]
      : [];
  const said = await Promise.all(
    Object.entries(input)
      .filter(([field]) => field !== "book")
      .map(async ([field, value]) => await fieldSaid(field, value, input, refers[field], things)),
  );
  const reach = name === "apply_rules" ? [await reachOfRules(input, things, read)] : [];
  const all = [...said, ...reach];
  const title = sentence(spaced(name));
  const details = [
    ...inBook,
    ...[SAYS.get(name) ?? []].flat(),
    ...all.flatMap(({ lines }) => lines),
  ];
  return {
    title,
    details,
    seal: await sealOf([name, input, title, details, all.flatMap(({ about }) => about)]),
  };
};
