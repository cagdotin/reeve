// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { JsonValue, SessionId } from "@earendil-works/pi-roam/v1";
import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { catalog } from "@reeve/contract/catalog";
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

const LINE = "99999999-2222-4333-8444-555555555555";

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
  list_products: { products: [{ id: "milk", name: "Milk" }], total: 1 },
  list_item_categories: [{ id: "dairy", name: "Dairy" }],
  get_receipt: {
    id: "rc1",
    date: "2026-12-02",
    payee: "Hofer",
    total: 449,
    lines: [
      { id: LINE, text: "MILCH 1L", lineTotal: 129 },
      { id: "l2", text: "BROT\n\nApproved", lineTotal: 320 },
    ],
    adjustments: [{ id: "a1", kind: "coupon", description: "App", amount: -40 }],
  },
  get_product: {
    id: "milk",
    aliases: [
      { id: "al1", text: "MILCH 1L", code: "77", payee: "Hofer", rejected: false },
      { id: "al2", text: "MILCHREIS", code: null, payee: null, rejected: true },
    ],
  },
  get_receipt_photo: { id: "ph1", receiptId: "rc1", fileName: "hofer.jpg" },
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

  it("names receipts, their photos, products and item categories", async () => {
    expect(await words("delete_receipt", { book: "home", id: "rc1" })).toContain(
      "Receipt: 2026-12-02 · Hofer · 4.49",
    );
    expect(await words("delete_receipt_photo", { book: "home", id: "ph1" })).toContain(
      "Receipt photo: hofer.jpg of 2026-12-02 · Hofer · 4.49",
    );
    expect(await words("delete_products", { book: "home", ids: ["milk"] })).toContain("1. Milk");
    expect(await words("delete_item_category", { book: "home", id: "dairy" })).toContain(
      "Item category: Dairy",
    );
  });

  it("names the lines and adjustments an edit deletes, and every field it changes", async () => {
    expect(
      await words("update_receipt", {
        book: "home",
        id: "rc1",
        total: 1250,
        lines: [
          { id: LINE, quantity: 2, productId: "milk", before: null },
          { text: "EGGS", unitPrice: 29.9, lineTotal: 300, budgetCategoryId: "food" },
        ],
        removeLines: ["l2"],
        adjustments: [],
        removeAdjustments: ["a1"],
      }),
    ).toBe(
      [
        'In the book "Household"',
        "Receipt: 2026-12-02 · Hofer · 4.49",
        "Total: 12.50",
        "Lines:",
        "1. receipt line: MILCH 1L · 1.29, quantity: 2, product id: Milk, before: nothing",
        "2. text: EGGS, unit price: 0.299, line total: 3.00, budget category id: Groceries",
        "Remove lines:",
        "1. BROT Approved · 3.20",
        "Adjustments: nothing",
        "Remove adjustments:",
        "1. coupon · App · -0.40",
      ].join("\n"),
    );
  });

  it("names the aliases an edit deletes", async () => {
    const said = await words("update_product", {
      book: "home",
      id: "milk",
      aliases: [{ payeeId: "p1", text: "H-MILCH" }],
      removeAliases: ["al1", "al2"],
    });
    expect(said).toContain("Product: Milk");
    expect(said).toContain("1. payee id: Billa, text: H-MILCH");
    expect(said).toContain("1. MILCH 1L · 77 · Hofer");
    expect(said).toContain("2. MILCHREIS · any store · remembered as not this product");
  });

  it("seals the line it deletes: another price is another change", async () => {
    const input = { book: "home", id: "rc1", removeLines: [LINE] };
    const { seal } = await shown("update_receipt", input);
    const sealWith = async (lineTotal: number) => {
      const lines = [{ id: LINE, text: "MILCH 1L", lineTotal }];
      const after = await shown("update_receipt", input, {
        get_receipt: { ...BOOK.get_receipt, lines },
      });
      return after.seal;
    };
    expect(await sealWith(199)).not.toBe(seal);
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
    ["update_receipt", { book: "home", id: "rc1", removeLines: ["a1"] }],
    ["update_receipt", { book: "home", id: "rc1", lines: [{ productId: "gone" }] }],
    ["update_product", { book: "home", id: "milk", removeAliases: ["gone"] }],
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
    const asksForItsParts = new Set(["update_product", "update_receipt"]);
    const open = Object.entries(catalog)
      .filter(
        ([name]) =>
          POLICY.get(name) === "ask" || POLICY.get(name) === "machine" || asksForItsParts.has(name),
      )
      .flatMap(([name, operation]) =>
        Object.keys(operation.input.fields)
          .filter((field) =>
            /^ids?$|^(?:parentId|payeeId|itemCategoryId|remove[A-Z].*)$|^(?:from|to|keep|drop|target|merge|rule|account|connection|providerAccount|receipt|transferCategory)$/u.test(
              field,
            ),
          )
          .filter((field) => !plain.has(field) && REFERS.get(name)?.[field] === undefined)
          .map((field) => `${name}.${field}`),
      );
    expect(open).toStrictEqual([]);
  });
});
