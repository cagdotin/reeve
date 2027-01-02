import { describe, expect, it } from "vitest";
import { checksOf, standingOf } from "./progress.ts";

const format = (amount: number) => (amount / 100).toFixed(2);

const status = {
  itemsTotal: 1000,
  adjustmentsTotal: 0,
  expectedTotal: 1000,
  difference: 0,
  balanced: true,
  paidAmount: 1000,
  matched: true,
  categorized: true,
  applied: true,
  lineCount: 2,
  unassignedLines: 0,
  uncategorizedLines: 0,
};

interface Given {
  readonly status?: Partial<typeof status>;
  readonly date?: string;
  readonly total?: number;
  readonly paymentFound?: boolean;
  readonly paidOutside?: "cash" | "elsewhere";
}

const standing = ({ status: changed, ...receipt }: Given = {}) =>
  standingOf({
    receipt: {
      date: "2026-10-10",
      total: 1000,
      paidOutside: null,
      paymentFound: false,
      ...receipt,
      status: { ...status, ...changed },
    },
    firstTransaction: "2026-08-01",
    format,
  });

const unpaid = { matched: false, applied: false, paidAmount: 0 };

describe("standingOf", () => {
  it("says a receipt is done, and how it was paid outside the book", () => {
    expect(standing()).toEqual({ label: "Finished", tone: "done" });
    expect(standing({ paidOutside: "cash" }).label).toBe("Paid in cash");
  });
  it("puts a wrong sum before everything a person could do next", () => {
    const off = { ...unpaid, balanced: false, difference: -120, uncategorizedLines: 1 };
    expect(standing({ status: off, paymentFound: true })).toEqual({
      label: "1.20 off",
      tone: "warning",
    });
    expect(standing({ status: off, total: 0 }).label).toBe("Total is zero");
  });
  it("asks to confirm a payment that was found", () => {
    expect(standing({ status: unpaid, paymentFound: true }).label).toBe("Confirm payment");
  });
  it("offers what can be done before a payment nobody can find", () => {
    expect(standing({ status: { ...unpaid, uncategorizedLines: 2 } }).label).toBe(
      "Categorize 2 lines",
    );
    expect(standing({ status: { ...unpaid, lineCount: 0, balanced: false } }).label).toBe(
      "Add lines",
    );
    expect(standing({ status: unpaid })).toEqual({ label: "No payment found", tone: "quiet" });
  });
  it("says when no transaction could be there", () => {
    expect(standing({ status: unpaid, date: "2026-07-31" }).label).toBe("Before this book starts");
  });
  it("reads a part paid by size, a refund included", () => {
    expect(standing({ status: { ...unpaid, paidAmount: 400 } }).label).toBe("6.00 left to pay");
    expect(standing({ total: -500, status: { ...unpaid, paidAmount: -700 } }).label).toBe(
      "2.00 overpaid",
    );
  });
  it("ends with applying", () => {
    expect(standing({ status: { applied: false } }).label).toBe("Not applied");
  });
});

const openChecks = (receipt: Parameters<typeof checksOf>[0]) =>
  checksOf(receipt).flatMap(({ id, passed }) => (passed ? [] : [id]));

describe("checksOf", () => {
  it("passes all of a finished receipt", () => {
    const checks = checksOf({ paidOutside: null, status, warnings: [] });
    expect(checks.every(({ passed }) => passed)).toBe(true);
    expect(checks.map(({ label }) => label)).toEqual([
      "Adds up",
      "Prices match",
      "Categorized",
      "Paid",
      "Applied",
    ]);
  });
  it("names each one that is open", () => {
    const receipt = {
      paidOutside: null,
      status: { ...status, ...unpaid, balanced: false, uncategorizedLines: 1 },
      warnings: [{ code: "line_total_mismatch" as const, message: "", lineId: "l" }],
    };
    expect(openChecks(receipt)).toEqual(["balanced", "priced", "categorized", "paid", "applied"]);
    expect(checksOf(receipt).map(({ label }) => label)).toEqual([
      "Doesn't add up",
      "A price differs",
      "1 to categorize",
      "Not paid",
      "Not applied",
    ]);
  });
  it("asks nothing of a transaction when it was paid in cash", () => {
    expect(
      checksOf({ paidOutside: "cash", status, warnings: [] }).map(({ label }) => label),
    ).toEqual(["Adds up", "Prices match", "Categorized", "Paid in cash"]);
  });
  it("checks nothing of an empty receipt", () => {
    const empty = { ...status, lineCount: 0 };
    expect(checksOf({ paidOutside: null, status: empty, warnings: [] })).toEqual([]);
  });
});
