import type { PricePoint } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import {
  buyAdvice,
  latestAt,
  pricedDays,
  priceMove,
  priceSeries,
  quantityText,
  signedPercent,
  sortPurchases,
  storeSlots,
} from "./prices.ts";

describe("signedPercent", () => {
  it("drops the decimal once it would be noise", () => {
    expect(signedPercent(4.25)).toBe("+4.3%");
    expect(signedPercent(-12.6)).toBe("−13%");
  });
});

const point = (
  date: string,
  pricePerBase: number | null,
  payeeId: string | null = "h",
  fields: Partial<PricePoint> = {},
): PricePoint => ({
  lineId: `${date}${payeeId}`,
  receiptId: "r",
  productId: "p",
  product: "P",
  date,
  payeeId,
  payee: payeeId,
  quantity: 1,
  unit: null,
  lineTotal: pricePerBase ?? 100,
  unitPrice: null,
  pricePerBase,
  ...fields,
});

describe("priceMove", () => {
  it("holds the latest price against the one before at the same store", () => {
    const move = priceMove([
      point("2026-01-01", 100),
      point("2026-02-01", 200),
      point("2026-03-01", null),
      point("2026-03-15", 250, "other"),
      point("2026-04-01", 300),
    ]);
    expect(move?.before).toMatchObject({ date: "2026-02-01", pricePerBase: 200 });
    expect(move?.latest.pricePerBase).toBe(300);
  });
  it("compares a kind only with itself", () => {
    const oat = { productId: "oat" };
    const move = priceMove([
      point("2026-01-01", 100, "h", oat),
      point("2026-02-01", 200),
      point("2026-03-01", 150, "h", oat),
    ]);
    expect(move?.before?.pricePerBase).toBe(100);
  });
  it("has nothing to say without a price, and no comparison with one", () => {
    expect(priceMove([point("2026-01-01", null)])).toBeNull();
    expect(priceMove([point("2026-01-01", 100)])?.before).toBeNull();
    expect(priceMove([point("2026-01-01", 90), point("2026-01-01", 100)])?.before).toBeNull();
    expect(
      priceMove([point("2026-01-01", 100, "a"), point("2026-02-01", 90, "b")])?.before,
    ).toBeNull();
  });
});

describe("pricedDays", () => {
  it("counts the days with a price once", () => {
    const rows = [
      point("2026-01-01", 5, "a"),
      point("2026-01-01", 6, "b"),
      point("2026-02-01", null),
    ];
    expect(pricedDays(rows)).toBe(1);
  });
});

const store = (payee: string, latest: number, latestDate: string) => ({
  payeeId: payee,
  payee,
  latest,
  latestDate,
  average: latest,
  purchases: 1,
});

describe("buyAdvice", () => {
  const now = "2026-11-01";
  it("picks the cheapest recent price, naming an older, lower one", () => {
    const advice = buyAdvice(
      [
        store("Old", 90, "2025-01-01"),
        store("Near", 100, "2026-10-01"),
        store("Far", 120, "2026-09-01"),
      ],
      now,
    );
    expect(advice?.store.payee).toBe("Near");
    expect(advice?.next?.payee).toBe("Far");
    expect(advice?.older?.payee).toBe("Old");
    expect(advice?.stale).toBe(false);
  });
  it("says so when every price is old", () => {
    const advice = buyAdvice([store("A", 90, "2025-01-01"), store("B", 95, "2025-02-01")], now);
    expect(advice).toMatchObject({ stale: true, older: null });
    expect(advice?.store.payee).toBe("A");
  });
  it("has nothing without stores", () => {
    expect(buyAdvice([], now)).toBeNull();
  });
  it("says Only bought from the stores, not from which is fresh", () => {
    const june = "2026-06-01";
    const fresh = store("Fresh", 100, "2026-05-22");
    const old = store("Old", 120, "2025-08-05");
    expect(buyAdvice([fresh, old], june)?.only).toBe(false);
    expect(buyAdvice([fresh], june)?.only).toBe(true);
    expect(buyAdvice([old], june)?.only).toBe(true);
  });
});

describe("priceSeries", () => {
  it("gives a row a day in the shown unit, and a store its slot by use", () => {
    const points = [
      point("2026-01-01", 2, "a"),
      point("2026-01-01", 3, "b"),
      point("2026-01-05", 2.5, "b"),
      point("2026-01-06", null, "c"),
    ];
    const slots = storeSlots(points);
    const { dates, stores } = priceSeries(points, "g", slots);
    expect(dates).toEqual(["2026-01-01", "2026-01-05"]);
    expect(stores).toEqual([
      { slot: 0, name: "b", prices: [3000, 2500] },
      { slot: 1, name: "a", prices: [2000, null] },
    ]);
    expect(priceSeries(points.slice(0, 1), "g", slots).stores).toEqual([
      { slot: 1, name: "a", prices: [2000] },
    ]);
  });
  it("draws stores past the slots as one line", () => {
    const points = Array.from({ length: 9 }, (_, index) =>
      point(`2026-01-0${index + 1}`, 100, `s${index}`),
    );
    const { stores } = priceSeries(points, "piece", storeSlots(points));
    expect(stores).toHaveLength(8);
    expect(stores.at(-1)).toMatchObject({
      slot: 7,
      name: "Other stores",
      prices: [...Array.from({ length: 7 }, () => null), 100, 100],
    });
  });
});

describe("latestAt", () => {
  it("finds a store's newest priced purchase", () => {
    const rows = [
      point("2026-01-01", 5, "a"),
      point("2026-02-01", 6, "a"),
      point("2026-03-01", null, "a"),
    ];
    expect(latestAt(rows, "a")?.date).toBe("2026-02-01");
    expect(latestAt(rows, "b")).toBeUndefined();
  });
});

describe("sortPurchases", () => {
  it("sorts by date newest first and puts no price last", () => {
    const rows = [point("2026-01-01", 5), point("2026-02-01", null), point("2026-03-01", 9)];
    expect(sortPurchases(rows, { key: "date", descending: true }).map((p) => p.date)).toEqual([
      "2026-03-01",
      "2026-02-01",
      "2026-01-01",
    ]);
    expect(
      sortPurchases(rows, { key: "per", descending: false }).map((p) => p.pricePerBase),
    ).toEqual([5, 9, null]);
  });
});

describe("quantityText", () => {
  it("reads in the unit the price does", () => {
    expect(quantityText(1500, "ml")).toBe("1.5 L");
    expect(quantityText(24, "piece")).toBe("24 pc");
    expect(quantityText(3.14, "kg")).toBe("3.1 kg");
  });
});
