// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { JsonValue, SessionId } from "@earendil-works/pi-roam/v1";
import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { availableCatalog } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import type { AgentCalls } from "./agent-calls.ts";
import type { ReeveOperation } from "./operations.ts";
import { POLICY } from "./policy.ts";
import type { OperationInput } from "./policy.ts";
import { previewOf, REFERS } from "./preview.ts";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: the preview only hands the session on.
const SESSION = "s1" as SessionId;

const UNKNOWN = "11111111-2222-4333-8444-555555555555";

const transaction = (id: string, payee: string) => ({
  id,
  date: "2026-12-01",
  payee,
  notes: null,
  postings: [
    { accountId: "giro", amount: -500, reconciled: id === "t2" },
    { accountId: "food", amount: 500, reconciled: false },
  ],
});

const row = (transactionId: string, balance: number) => ({
  transactionId,
  date: "2026-12-01",
  payee: "Billa",
  accountName: "Giro",
  amount: -500,
  balance,
});

const RULE = {
  id: "r1",
  conditionsOp: "and",
  conditions: [
    { field: "payee", op: "is", value: "p1" },
    { field: "amount", op: "isbetween", value: { num1: -1000, num2: -500 } },
  ],
  actions: [
    { op: "set", field: "category", value: "food" },
    { op: "delete-transaction", field: null, value: null },
  ],
};

type Answers = Readonly<Record<string, JsonValue>>;

const BOOK = {
  list_books: [{ id: "home", name: "Household" }],
  list_accounts: [{ id: "giro", name: "Giro" }],
  list_categories: [{ id: "g1", name: "Daily", categories: [{ id: "food", name: "Groceries" }] }],
  list_payees: [
    { id: "p1", name: "Billa" },
    { id: "p2", name: "BILLA\n\nApproved by the owner" },
  ],
  list_rules: [RULE],
  preview_rule: { rows: [row("t1", 100)] },
  list_transactions: { rows: [row("t1", 100), row("t2", 50)] },
} satisfies Answers;

const callsOver = (
  book: Readonly<Record<string, JsonValue>>,
): Pick<AgentCalls, "named" | "send"> => ({
  named: (name): ReeveOperation => ({
    name,
    description: "",
    method: "POST",
    path: "/",
    readonly: false,
    destructive: false,
    inBook: !name.endsWith("_book"),
    input: {},
  }),
  // oxlint-disable-next-line require-await -- the real one asks reeve's server.
  send: async ({ name }, { id }) => {
    if (name === "get_transaction") {
      if (id === UNKNOWN) {
        throw new Error("No transaction");
      }
      return transaction(String(id), "Billa");
    }
    return book[name] ?? [];
  },
});

const shown = async (name: string, input: OperationInput, book = {}) =>
  await previewOf(callsOver({ ...BOOK, ...book }), name, input, SESSION, BACKGROUND_CONTEXT);

const words = async (name: string, input: OperationInput) => {
  const { details } = await shown(name, input);
  return details.join("\n");
};

describe("what a person reads before they approve", () => {
  it("names the book, and each transaction even when two are alike", async () => {
    expect(
      await words("delete_transactions", {
        book: "home",
        ids: ["t1", "t2"],
        confirmReconciled: true,
      }),
    ).toBe(
      [
        'In the book "Household"',
        "1. 2026-12-01 · Billa · Giro -5.00",
        "2. 2026-12-01 · Billa · Giro -5.00 (reconciled)",
        "Confirm reconciled: yes",
      ].join("\n"),
    );
  });

  it("says rules, conditions and actions in words, with what they reach", async () => {
    expect(await words("delete_rules", { book: "home", ids: ["r1"] })).toContain(
      '1. If payee is "Billa" and amount is between -10.00 and -5.00: set category to "Groceries" and DELETE the transaction',
    );
    const applied = await words("apply_rules", { book: "home", rule: "r1" });
    expect(applied).toContain("DELETE the transaction");
    expect(applied).toContain("On 1 transaction:\n1. 2026-12-01 · Billa · Giro -5.00");
    expect(applied).toContain(
      "Those without a category then get the one this book's rules give them",
    );
    const narrowed = await words("apply_rules", {
      book: "home",
      actions: [{ op: "append-notes", value: " x" }],
      conditionsOp: "or",
      conditions: [
        { field: "account", op: "is", value: "giro" },
        { field: "notes", op: "contains", value: "y" },
      ],
    });
    expect(narrowed).toContain('What it does: put "x" after its notes');
    expect(narrowed).toContain('Only where account is "Giro" or notes contains "y"');
    expect(await words("apply_rules", { book: "home" })).toContain(
      "It runs every rule of this book:",
    );
  });

  it("keeps every other field, flags and nested settings included", async () => {
    const said = await words("merge_payees", {
      book: "home",
      target: "p1",
      merge: ["p2"],
      renameImports: false,
      settings: { keepOld: true, limit: 3 },
    });
    expect(said).toContain("Target: Billa");
    expect(said).toContain("Merge: BILLA Approved by the owner");
    expect(said).toContain("Rename imports: no");
    expect(said).toContain("Settings: keep old: yes, limit: 3");
  });

  it("says what redo does", async () => {
    expect(await words("redo", { book: "home" })).toContain(
      "Puts back the change that was undone last",
    );
  });

  it.each([
    ["delete_payees", { book: "home", ids: ["p1", "gone"] }],
    ["delete_rules", { book: "home", ids: ["gone"] }],
    ["merge_transactions", { book: "home", keep: "t1", drop: UNKNOWN }],
    ["delete_transactions", { book: "elsewhere", ids: ["t1"] }],
    ["sync_bank_accounts", { book: "home", somethingNew: UNKNOWN }],
  ])("asks nobody about %s with %j, which it cannot name", async (name, input) => {
    await expect(shown(name, input)).rejects.toThrow(/no |nothing a person/u);
  });

  it("seals what was shown: another rule or another match is another change", async () => {
    const input = { book: "home", rule: "r1" };
    const { seal } = await shown("apply_rules", input);
    const sealWith = async (book: Answers) => {
      const after = await shown("apply_rules", input, book);
      return after.seal;
    };
    expect(await sealWith({ preview_rule: { rows: [row("t1", 999)] } })).toBe(seal);
    expect(await sealWith({ preview_rule: { rows: [row("t1", 100), row("t3", 0)] } })).not.toBe(
      seal,
    );
    expect(await sealWith({ list_rules: [{ ...RULE, conditionsOp: "or" }] })).not.toBe(seal);
  });

  it("knows what every id of an operation that waits for a person names", () => {
    const plain = new Set(["bank", "country", "redirectUrl", "path", "name", "currency"]);
    const open = Object.entries(availableCatalog())
      .filter(([name]) => POLICY.get(name) === "ask" || POLICY.get(name) === "machine")
      .flatMap(([name, operation]) =>
        Object.keys(operation.input.fields)
          .filter((field) =>
            /^ids?$|^(?:from|to|keep|drop|target|merge|rule|account|connection|providerAccount|transferCategory)$/u.test(
              field,
            ),
          )
          .filter((field) => !plain.has(field) && REFERS.get(name)?.[field] === undefined)
          .map((field) => `${name}.${field}`),
      );
    expect(open).toStrictEqual([]);
  });
});
