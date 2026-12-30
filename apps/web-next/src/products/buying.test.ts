import { describe, expect, it } from "@effect/vitest";
import { adviceHeadline, adviceNotes, rhythmText } from "./buying.ts";
import type { StoreLike } from "./prices.ts";

const store = (payee: string, latest: number, latestDate = "2026-10-01"): StoreLike => ({
  payeeId: payee,
  payee,
  latest,
  latestDate,
  average: latest,
  purchases: 1,
});

const words = { price: (amount: number) => `${amount} / L`, day: (date: string) => date };

const advice = { store: store("Near", 100), stale: false, next: null, older: null, only: false };

describe("adviceNotes", () => {
  it("says how much less it costs than the next store", () => {
    expect(adviceNotes({ ...advice, next: store("Far", 125) }, words)).toEqual([
      "20% less than Far at 125 / L",
    ]);
    expect(adviceNotes({ ...advice, next: store("Same", 100) }, words)).toEqual([]);
  });
  it("warns about a kind, an old price and a lower one too long ago", () => {
    const old = store("Gone", 80, "2024-01-01");

    expect(adviceNotes({ ...advice, stale: true, older: old }, words, "Oat drink")).toEqual([
      "That is for Oat drink. Open a kind to compare like with like.",
      "Its price is from 2026-10-01: nothing recent to go by.",
      "Gone was 80 / L on 2024-01-01, too long ago to go by.",
    ]);
  });
  it("names the only store as the only one", () => {
    expect(adviceHeadline(advice)).toBe("Buy at Near");
    expect(adviceHeadline({ ...advice, only: true })).toBe("Only bought at Near");
  });
});

describe("rhythmText", () => {
  it("rounds the days and says today for today", () => {
    const text = rhythmText({ intervalDays: 6.6, lastBought: "2026-10-01" }, "2026-10-04");

    expect(text).toBe("You buy it about every 7 days; last 3 days ago.");
    expect(rhythmText({ intervalDays: 7, lastBought: "2026-10-04" }, "2026-10-04")).toContain(
      "last today",
    );
    expect(rhythmText({ intervalDays: null, lastBought: "2026-10-04" }, "2026-10-04")).toBeNull();
  });
});
