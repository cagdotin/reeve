import { Effect } from "effect";
import {
  allocate,
  baseQuantity,
  closestInTime,
  convertQuantity,
  lineAmount,
  nameSimilarity,
  normalizeText,
  planSplit,
  pricePerBase,
  purchaseStamp,
  receiptTotals,
  scoreMatch,
  storeSimilarity,
  wordOverlap,
} from "@reeve/contract/receipts";
import type { MatchCandidateInput, MatchInput, PricedLine } from "@reeve/contract/receipts";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const RECEIPTS_PROJECT_ARITHMETIC_IN_DOLLARS_TAX_AS_ADJUSTMENT = [
  {
    id: "two-positive-midpoint-lines",
    lines: [
      [0.5, 2.01, 1.01],
      [0.5, 2.01, 1.01],
    ],
    tax: 0,
    adjustments: [],
    payments: [2.02],
    subtotal: 2.02,
    adjustmentTotal: 0,
    expectedTotal: 2.02,
    difference: 0,
    tolerated: true,
  },
  {
    id: "round-each-small-line-before-summing",
    lines: [
      [0.5, 0.01, 0.01],
      [0.5, 0.01, 0.01],
    ],
    tax: 0,
    adjustments: [],
    payments: [0.02],
    subtotal: 0.02,
    adjustmentTotal: 0,
    expectedTotal: 0.02,
    difference: 0,
    tolerated: true,
  },
  {
    id: "four-place-operands",
    lines: [
      [1.2345, 7.8912, 9.74],
      [0.0001, 99.9999, 0.01],
    ],
    tax: 0.23,
    adjustments: [-0.05, 0.02],
    payments: [3.3, 3.3, 3.35],
    subtotal: 9.75,
    adjustmentTotal: -0.03,
    expectedTotal: 9.95,
    difference: 0,
    tolerated: true,
  },
  {
    id: "repeated-fractional-payments",
    lines: [[1, 0.3, 0.3]],
    tax: 0,
    adjustments: [],
    payments: [0.1, 0.1, 0.1],
    subtotal: 0.3,
    adjustmentTotal: 0,
    expectedTotal: 0.3,
    difference: 0,
    tolerated: true,
  },
  {
    id: "tax-and-signed-adjustments",
    lines: [[1, 12.34, 12.34]],
    tax: 1.23,
    adjustments: [-0.57, 0.1],
    payments: [10, 3.1],
    subtotal: 12.34,
    adjustmentTotal: -0.47,
    expectedTotal: 13.1,
    difference: 0,
    tolerated: true,
  },
  {
    id: "exact-balance",
    lines: [[1, 1, 1]],
    tax: 0,
    adjustments: [],
    payments: [1],
    subtotal: 1,
    adjustmentTotal: 0,
    expectedTotal: 1,
    difference: 0,
    tolerated: true,
  },
  {
    id: "one-cent-less-payment",
    lines: [[1, 1, 1]],
    tax: 0,
    adjustments: [],
    payments: [0.99],
    subtotal: 1,
    adjustmentTotal: 0,
    expectedTotal: 1,
    difference: -0.01,
    tolerated: true,
  },
  {
    id: "one-cent-more-payment",
    lines: [[1, 1, 1]],
    tax: 0,
    adjustments: [],
    payments: [1.01],
    subtotal: 1,
    adjustmentTotal: 0,
    expectedTotal: 1,
    difference: 0.01,
    tolerated: true,
  },
  {
    id: "two-cents-less-payment",
    lines: [[1, 1, 1]],
    tax: 0,
    adjustments: [],
    payments: [0.98],
    subtotal: 1,
    adjustmentTotal: 0,
    expectedTotal: 1,
    difference: -0.02,
    tolerated: false,
  },
  {
    id: "two-cents-more-payment",
    lines: [[1, 1, 1]],
    tax: 0,
    adjustments: [],
    payments: [1.02],
    subtotal: 1,
    adjustmentTotal: 0,
    expectedTotal: 1,
    difference: 0.02,
    tolerated: false,
  },
] as const;

const cents = (dollars: number) => Number((dollars * 100).toFixed(6));

describe("the receipt arithmetic fixture", () => {
  it.each(RECEIPTS_PROJECT_ARITHMETIC_IN_DOLLARS_TAX_AS_ADJUSTMENT)("$id", (fixture) => {
    const lines = fixture.lines.map(([quantity, unitPrice]) => ({
      lineTotal: lineAmount(quantity, cents(unitPrice)),
    }));
    expect(lines.map((line) => line.lineTotal)).toEqual(
      fixture.lines.map((each) => cents(each[2])),
    );
    const adjustments = [fixture.tax, ...fixture.adjustments].flatMap((amount) =>
      amount === 0 ? [] : [{ amount: cents(amount) }],
    );
    const total = fixture.payments.map(cents).reduce((a, b) => a + b, 0);
    const totals = receiptTotals({
      lines,
      adjustments,
      payments: [{ amount: total }],
      paidOutside: null,
      total,
    });
    expect(totals.itemsTotal).toBe(cents(fixture.subtotal));
    expect(totals.adjustmentsTotal).toBe(cents(fixture.tax) + cents(fixture.adjustmentTotal));
    expect(totals.expectedTotal).toBe(cents(fixture.expectedTotal));
    expect(totals.difference).toBe(cents(fixture.difference));
    expect(totals.balanced).toBe(fixture.tolerated);
  });

  describe("through create_receipt", () => {
    let s: Scratch;
    beforeEach(() =>
      Effect.gen(function* setUp() {
        s = yield* scratch;
      }),
    );

    it.effect.each(RECEIPTS_PROJECT_ARITHMETIC_IN_DOLLARS_TAX_AS_ADJUSTMENT)("$id", (fixture) =>
      Effect.gen(function* body() {
        const { receipt } = yield* s.call("create_receipt", {
          date: "2026-10-10",
          total: fixture.payments.map(cents).reduce((a, b) => a + b, 0),
          lines: fixture.lines.map(([quantity, unitPrice], index) => ({
            text: `line ${index}`,
            quantity,
            unitPrice: cents(unitPrice),
          })),
          adjustments: [
            ...(fixture.tax === 0 ? [] : [{ kind: "tax" as const, amount: cents(fixture.tax) }]),
            ...fixture.adjustments.map((amount) => ({
              kind: "other" as const,
              amount: cents(amount),
            })),
          ],
        });

        expect(receipt.status).toMatchObject({
          itemsTotal: cents(fixture.subtotal),
          expectedTotal: cents(fixture.expectedTotal),
          difference: cents(fixture.difference),
          balanced: fixture.tolerated,
        });
      }),
    );
  });
});

describe("rounding", () => {
  it("multiplies as decimals before rounding", () => {
    expect(lineAmount(0.5, 201)).toBe(101);
    expect(lineAmount(3, 33.335)).toBe(100);
    expect(lineAmount(1.005, 100)).toBe(101);
    expect(lineAmount(-0.5, 201)).toBe(-101);
    expect(lineAmount(1.5e-7, 1e7)).toBe(2);
  });
});

describe("allocation", () => {
  it("splits by largest remainder, exact to the cent", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1000, [333, 333, 334])).toEqual([333, 333, 334]);
    expect(allocate(10, [])).toEqual([]);
    expect(allocate(7, [0, 0])).toEqual([7, 0]);
  });

  it("handles negative weights and negative totals", () => {
    const shares = allocate(950, [1000, -100]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(950);
    expect(shares).toEqual([1056, -106]);
    expect(allocate(-100, [1, 2]).reduce((a, b) => a + b, 0)).toBe(-100);
    expect(allocate(5, [100, -100]).reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("answers in whole cents when a damaged book holds a fraction", () => {
    expect(allocate(300.4, [100.4, 200])).toEqual([100, 200]);
  });

  it("loses no cent when the lines nearly cancel", () => {
    const shares = allocate(-12_729_862, [1_514_906_603, -1_514_906_600]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(-12_729_862);
  });
});

const line = (
  quantity: number,
  unit: PricedLine["unit"],
  lineTotal: number,
  packSize: number | null = null,
) => ({
  quantity,
  unit,
  lineTotal,
  packSize,
});

describe("units and price normalisation", () => {
  it("converts within a dimension only", () => {
    expect(convertQuantity(500, "g", "kg")).toBe(0.5);
    expect(convertQuantity(1, "lb", "g")).toBeCloseTo(453.59237);
    expect(convertQuantity(1, "l", "ml")).toBe(1000);
    expect(convertQuantity(1, "kg", "l")).toBeNull();
  });
  it("measures weighed lines, counted lines with a size, and packs", () => {
    const perKg = { unit: "kg" as const, size: null, sizeUnit: null };
    expect(pricePerBase(line(0.5, "kg", 150), perKg)).toBe(300);
    expect(pricePerBase(line(250, "g", 100), perKg)).toBe(400);
    expect(pricePerBase(line(1, "lb", 453.59237), perKg)).toBe(1000);
    expect(pricePerBase(line(2, null, 300), perKg)).toBeNull();
    const milk = { unit: "l" as const, size: 500, sizeUnit: "ml" as const };
    expect(baseQuantity(line(2, null, 0), milk)).toBe(1);
    expect(pricePerBase(line(2, null, 150), milk)).toBe(150);
    expect(pricePerBase(line(1, "pack", 450, 6), milk)).toBe(150);
    expect(
      pricePerBase(line(1, "pack", 450, 6), { unit: "piece", size: null, sizeUnit: null }),
    ).toBe(75);
    expect(pricePerBase(line(1, "kg", 100), milk)).toBeNull();
  });
});

describe("text", () => {
  it("normalises receipt text for matching", () => {
    expect(normalizeText("  ORG   Milk\t1L ")).toBe("org milk 1l");
  });
  it("scores word overlap and name similarity", () => {
    expect(wordOverlap("Organic Milk 1L", "milk organic")).toBeCloseTo(2 / 3);
    expect(nameSimilarity("REWE Markt GmbH", "rewe markt gmbh")).toBe(1);
    expect(nameSimilarity("REWE", "REWE Markt 123")).toBe(0.8);
    expect(nameSimilarity("Whole Foods", "WHOLEFDS MKT 10234")).toBeGreaterThan(0.3);
    expect(nameSimilarity("Shell", "Aldi")).toBeLessThan(0.2);
  });
});

const isSure = (own: MatchInput, other: MatchCandidateInput) =>
  present(scoreMatch(own, other)).sure;

const minutesAway = (minutes: number | null) => ({ minutes });

const stampAt = (time: string, date = "2026-10-10") => ({ stamp: { date, time } });

describe("match scores", () => {
  const receipt: MatchInput = {
    amount: 5000,
    date: "2026-10-10",
    time: null,
    payeeId: "p1",
    payeeNames: ["Grocer"],
  };
  const candidate = {
    amount: 5000,
    claimed: 0,
    days: 0,
    stamp: null,
    payeeId: "p1",
    payeeNames: ["Grocer"],
    paidStoreBefore: false,
  };
  const stranger = { ...candidate, payeeId: "p2", payeeNames: ["Someone"] };
  it("prefers exact amounts, near days and the same payee", () => {
    expect(scoreMatch(receipt, candidate)).toMatchObject({ score: 1, amount: "exact", payee: 1 });
    expect(present(scoreMatch(receipt, { ...candidate, days: 5 })).score).toBeLessThan(1);
    expect(
      present(scoreMatch(receipt, { ...candidate, payeeId: null, payeeNames: [] })).score,
    ).toBe(0.75);
  });

  it("allows a tip of up to 30% and nothing else", () => {
    expect(scoreMatch(receipt, { ...candidate, amount: 6000 })).toMatchObject({ amount: "tip" });
    expect(scoreMatch(receipt, { ...candidate, amount: 6600 })).toBeNull();
    expect(scoreMatch(receipt, { ...candidate, amount: 4000 })).toBeNull();
  });

  it("keeps to the window and skips what other receipts claim", () => {
    expect(scoreMatch(receipt, { ...candidate, days: -4 })).toBeNull();
    expect(scoreMatch(receipt, { ...candidate, days: 11 })).toBeNull();
    expect(scoreMatch(receipt, { ...candidate, claimed: 5000 })).toBeNull();
    expect(scoreMatch(receipt, { ...candidate, amount: 8000, claimed: 3000 })).toMatchObject({
      amount: "exact",
    });
  });

  it("is sure of an exact amount from a known payee, one day early to three days late", () => {
    const days = [-3, -2, -1, 0, 1, 2, 3, 4, 10];
    expect(days.filter((day) => isSure(receipt, { ...candidate, days: day }))).toEqual([
      -1, 0, 1, 2, 3,
    ]);
    expect(isSure(receipt, { ...candidate, amount: 5500 })).toBe(false);
    expect(isSure(receipt, stranger)).toBe(false);
    expect(isSure(receipt, { ...stranger, paidStoreBefore: true })).toBe(true);
  });

  it("is sure of a stranger when the bank names the same minutes, also five days late", () => {
    const timed = { ...receipt, time: "21:50" };
    expect(isSure(timed, { ...stranger, ...stampAt("21:53") })).toBe(true);
    expect(isSure(timed, { ...stranger, ...stampAt("21:53"), days: 5 })).toBe(true);
    expect(isSure(timed, { ...stranger, ...stampAt("21:53"), days: 6 })).toBe(false);
    expect(isSure(timed, { ...stranger, ...stampAt("22:30") })).toBe(false);
    expect(
      isSure({ ...timed, time: "23:58" }, { ...stranger, ...stampAt("00:03", "2026-10-11") }),
    ).toBe(true);
  });

  it("rules out a purchase the bank puts on another day", () => {
    const other = { ...candidate, days: 1, stamp: { date: "2026-10-11", time: "09:00" } };
    expect(scoreMatch(receipt, other)).toMatchObject({ sure: false, dayPossible: false });
  });

  it("keeps the closest of several in time, and all of them when it is a close call", () => {
    expect(closestInTime([minutesAway(8), minutesAway(1), minutesAway(null)])).toEqual([
      minutesAway(1),
    ]);
    expect(closestInTime([minutesAway(4), minutesAway(1)])).toHaveLength(2);
    expect(closestInTime([minutesAway(null), minutesAway(40)])).toHaveLength(2);
  });
});

describe("the purchase a bank's note names", () => {
  it("reads the day and time, in the year before the booking", () => {
    expect(purchaseStamp("POS 42 K2 27.10. 21:53", "2026-10-29")).toEqual({
      date: "2026-10-27",
      time: "21:53",
    });
    expect(purchaseStamp("K1 31.12. 18:05", "2027-01-02")?.date).toBe("2026-12-31");
  });
  it("reads nothing from other notes or impossible days", () => {
    expect(purchaseStamp(null, "2026-10-29")).toBeNull();
    expect(purchaseStamp("weekly shop 27.10. 21:53", "2026-10-29")).toBeNull();
    expect(purchaseStamp("K2 31.02. 21:53", "2026-10-29")).toBeNull();
  });
});

describe("store names", () => {
  it("are alike when they share the word that names the store", () => {
    expect(storeSimilarity("Café Müller GmbH", "CAFE MUELLER WIEN")).toBeGreaterThanOrEqual(0.5);
    expect(storeSimilarity("INTERSPAR Filiale 12", "Interspar dankt")).toBeGreaterThanOrEqual(0.5);
    expect(storeSimilarity("Shell GmbH", "Aldi GmbH")).toBeLessThan(0.5);
  });
});

describe("a receipt paid in cash or elsewhere", () => {
  it("counts as paid in full", () => {
    const input = { lines: [{ lineTotal: 500 }], adjustments: [], payments: [], total: 500 };
    expect(receiptTotals({ ...input, paidOutside: null }).matched).toBe(false);
    expect(receiptTotals({ ...input, paidOutside: "cash" }).matched).toBe(true);
  });
});

const receiptLines = (...pairs: [string | null, number][]) =>
  pairs.map(([budgetCategoryId, lineTotal]) => ({ budgetCategoryId, lineTotal }));

describe("split plans", () => {
  it("spreads adjustments and a tip over categories, exact to the bank's amount", () => {
    const plan = planSplit({
      amount: 1200,
      receipts: [
        { id: "r", amount: 1000, lines: receiptLines(["food", 600], ["home", 300], ["food", 33]) },
      ],
      remainderCategory: null,
      currentCategory: undefined,
    });
    expect(plan).toMatchObject({ ok: true, spread: true, remainder: null });
    if (!plan.ok) {
      return;
    }
    expect(plan.splits).toEqual([
      { categoryId: "food", amount: 814 },
      { categoryId: "home", amount: 386 },
    ]);
  });

  it("keeps money beyond a tip on the current category, else asks", () => {
    const receipts = [{ id: "r", amount: 500, lines: receiptLines(["food", 500]) }];
    expect(
      planSplit({ amount: 1000, receipts, remainderCategory: null, currentCategory: "misc" }),
    ).toMatchObject({
      ok: true,
      remainder: { amount: 500, categoryId: "misc" },
    });
    expect(
      planSplit({ amount: 1000, receipts, remainderCategory: null, currentCategory: undefined }).ok,
    ).toBe(false);
    expect(
      planSplit({ amount: 1000, receipts, remainderCategory: "x", currentCategory: undefined }),
    ).toMatchObject({
      remainder: { categoryId: "x" },
    });
  });

  it("refuses lines without a budget category", () => {
    const plan = planSplit({
      amount: 100,
      receipts: [{ id: "r", amount: 100, lines: receiptLines([null, 100]) }],
      remainderCategory: null,
      currentCategory: null,
    });
    expect(plan.ok).toBe(false);
  });
});
