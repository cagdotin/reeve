import { availableCatalog } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import { POLICY, rightFor, verdictFor } from "./policy.ts";

const catalog = Object.entries(availableCatalog());

const kindFor = (operation: string, input = {}) => verdictFor(operation, input).kind;

describe("what Pi may do to the budget", () => {
  it("has a rule for every operation reeve offers", () => {
    expect(catalog.map(([name]) => name).filter((name) => !POLICY.has(name))).toStrictEqual([]);
  });

  it("names no operation reeve does not offer", () => {
    const offered = new Set(catalog.map(([name]) => name));
    expect([...POLICY.keys()].filter((name) => !offered.has(name))).toStrictEqual([]);
  });

  it("calls nothing a read that reeve says changes the budget", () => {
    const reads = catalog.filter(([name]) => POLICY.get(name) === "read");
    expect(reads.length).toBeGreaterThan(50);
    expect(
      reads.filter(([, operation]) => !operation.readonly).map(([name]) => name),
    ).toStrictEqual([]);
  });

  it("lets no agent delete or reach a bank without a person", () => {
    const risky = catalog.filter(
      ([, operation]) => operation.destructive === true || operation.network === true,
    );
    expect(risky.length).toBeGreaterThan(20);
    expect(risky.filter(([name]) => kindFor(name) === "free").map(([name]) => name)).toStrictEqual(
      [],
    );
  });

  it("asks a person before a file on this computer is read or written", () => {
    expect(kindFor("preview_import", { path: "/Users/ann/statement.csv" })).toBe("ask");
    expect(kindFor("preview_import", { content: "date,amount" })).toBe("free");
    expect(kindFor("import_transactions", { path: "/Users/ann/statement.csv" })).toBe("ask");
    expect(kindFor("export_book", { path: "/Users/ann/backup" })).toBe("ask");
    expect(rightFor("preview_import", { path: "/etc/passwd" })).toBe("manage");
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
