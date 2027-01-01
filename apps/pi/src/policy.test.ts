import { catalog as everyOperation } from "@reeve/contract/catalog";
import type { Operation } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import { POLICY, rightFor, verdictFor } from "./policy.ts";

const catalog: readonly (readonly [string, Operation])[] = Object.entries(everyOperation);

const offered = new Set(catalog.map(([name]) => name));

const kindFor = (operation: string, input = {}) => verdictFor(operation, input).kind;

describe("what Pi may do to the budget", () => {
  it("has a rule for every operation reeve offers", () => {
    expect([...offered].filter((name) => !POLICY.has(name))).toStrictEqual([]);
  });

  it("names no operation reeve does not offer", () => {
    expect([...POLICY.keys()].filter((name) => !offered.has(name))).toStrictEqual([]);
  });

  it("calls nothing a read that reeve says changes the budget", () => {
    const reads = catalog.filter(([name]) => POLICY.get(name) === "read");
    expect(reads.length).toBeGreaterThan(50);
    expect(reads.flatMap(([name, operation]) => (operation.readonly ? [] : [name]))).toStrictEqual(
      [],
    );
  });

  it("lets no agent delete or reach a bank without a person", () => {
    const risky = catalog.filter(
      ([, operation]) => operation.destructive === true || operation.network === true,
    );
    expect(risky.length).toBeGreaterThan(20);
    expect(risky.flatMap(([name]) => (kindFor(name) === "free" ? [name] : []))).toStrictEqual([]);
  });

  it("asks a person before a file on this computer is read or written", () => {
    expect(kindFor("preview_import", { path: "/Users/ann/statement.csv" })).toBe("ask");
    expect(kindFor("preview_import", { content: "date,amount" })).toBe("free");
    expect(kindFor("export_book", { path: "/Users/ann/backup" })).toBe("ask");
    expect(rightFor("preview_import", { path: "/etc/passwd" })).toBe("manage");
    expect(kindFor("attach_receipt_photo", { path: "/Users/ann/receipt.jpg" })).toBe("ask");
    expect(kindFor("attach_receipt_photo", { content: "aGk=" })).toBe("free");
  });

  it("asks before an edit deletes part of a receipt or product", () => {
    for (const [operation, field] of [
      ["update_receipt", "removeLines"],
      ["update_receipt", "removeAdjustments"],
      ["update_product", "removeAliases"],
    ] as const) {
      expect(kindFor(operation, { id: "x", [field]: ["y"] })).toBe("ask");
      expect(kindFor(operation, { id: "x", [field]: [] })).toBe("free");
      expect(rightFor(operation, { id: "x", [field]: ["y"] })).toBe("write");
    }
    expect(kindFor("update_receipt", { id: "x", lines: [{ id: "y", quantity: 2 }] })).toBe("free");
    expect(kindFor("update_product", { id: "x", aliases: [{ text: "MILK" }] })).toBe("free");
  });

  it("lets no field that removes or deletes through without a person", () => {
    const fields = catalog.flatMap(([name, operation]) =>
      Object.keys(operation.input.fields)
        .filter((field) => /^(?:remove|delete)(?:$|[A-Z])/u.test(field))
        .map((field) => [name, field] as const),
    );
    expect(fields.length).toBeGreaterThan(2);
    expect(
      fields.filter(([name, field]) => kindFor(name, { [field]: ["y"] }) === "free"),
    ).toStrictEqual([]);
  });

  it("asks before reeve may fetch from the bank by itself", () => {
    expect(kindFor("update_book", { bankAutoSync: true })).toBe("ask");
    expect(kindFor("update_book", { bankAutoSync: false })).toBe("ask");
    expect(kindFor("update_book", { name: "Household" })).toBe("free");
  });

  it.each([
    ["create_transaction", { category: "c" }],
    [
      "create_transaction",
      {
        splits: [
          { amount: 1, category: null },
          { amount: 2, category: "c" },
        ],
      },
    ],
    ["update_transaction", { id: "t", category: "c" }],
    ["update_transaction", { id: "t", splits: [{ amount: 1, category: "c" }] }],
    ["update_transactions", { ids: ["t"], category: "c" }],
    ["import_transactions", { rows: [{ date: "2026-12-01", amount: 1, category: "c" }] }],
    ["import_transactions", { content: "date,amount,category" }],
    ["import_transactions", { path: "/Users/ann/statement.csv" }],
  ])("refuses %s with %j, which would teach reeve a rule", (operation, input) => {
    const verdict = verdictFor(operation, input);
    expect(verdict.kind === "refused" ? verdict.why : verdict.kind).toContain(
      "categorize_transactions",
    );
  });

  it.each([
    ["create_transaction", { payee: "Billa" }],
    ["update_transaction", { id: "t", category: null, notes: "n" }],
    ["update_transaction", { id: "t", splits: [{ amount: 1 }] }],
    ["import_transactions", { rows: [{ date: "2026-12-01", amount: 1, category: null }] }],
  ])("lets %s with %j through", (operation, input) => {
    expect(kindFor(operation, input)).toBe("free");
  });

  it("refuses bank secrets, rule learning, a bare undo and what it does not know", () => {
    expect(kindFor("set_bank_credentials")).toBe("refused");
    expect(kindFor("update_transactions", { ids: ["a"], category: "b" })).toBe("refused");
    expect(kindFor("update_transactions", { ids: ["a"], category: null })).toBe("free");
    expect(kindFor("update_transactions", { ids: ["a"], notes: "b" })).toBe("free");
    expect(kindFor("undo")).toBe("refused");
    expect(kindFor("format_the_disk")).toBe("refused");
    expect(rightFor("format_the_disk", {})).toBeUndefined();
  });
});
