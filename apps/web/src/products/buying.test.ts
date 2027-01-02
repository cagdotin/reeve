import { describe, expect, it } from "@effect/vitest";
import { adviceHeadline, adviceNotes, moveText, rhythmText } from "./buying.ts";
import type { StoreLike } from "./prices.ts";

const store = (payee: string, latest: number, latestDate = "2026-10-01"): StoreLike => ({
  payeeId: payee,
  payee,
  latest,
  latestDate,
  average: latest,
  purchases: 1,
});

const day = (date: string) => date;

const words = { price: (amount: number) => `${amount} / L`, day };

const advice = { store: store("Near", 100), stale: false, next: null, older: null, only: false };

describe("adviceNotes", () => {
  it("says how much less it costs than the next store", () => {
    expect(adviceNotes({ ...advice, next: store("Far", 125) }, words)).toEqual([
      "20% less than Far.",
    ]);
    expect(adviceNotes({ ...advice, next: store("Same", 100) }, words)).toEqual([]);
  });
  it("warns about a kind, an old price and a lower one too long ago", () => {
    const old = store("Gone", 80, "2024-01-01");
    expect(adviceNotes({ ...advice, stale: true, older: old }, words, "Oat drink")).toEqual([
      "That is for Oat drink.",
      "Its price is from 2026-10-01: nothing recent to go by.",
      "Gone was 80 / L on 2024-01-01, too long ago to go by.",
    ]);
  });
  it("does not call an old price recent", () => {
    expect(adviceHeadline(advice, words)).toBe("Cheapest lately: Near, 100 / L");
    expect(adviceHeadline({ ...advice, stale: true }, words)).toBe(
      "Cheapest so far: Near, 100 / L",
    );
  });
});

const at = (pricePerBase: number) => ({ pricePerBase, date: "2026-10-01" });

const rhythm = (intervalDays: number | null, today: string) =>
  rhythmText({ intervalDays, lastBought: "2026-10-01" }, today);

describe("moveText", () => {
  it("says how a price moved and since when", () => {
    const before = { pricePerBase: 100, date: "2026-09-01" };
    expect(moveText(before, at(150), day)).toBe("+50% since 2026-09-01");
    expect(moveText(before, at(95), day)).toBe("−5.0% since 2026-09-01");
    expect(moveText(before, at(100), day)).toBe("unchanged since 2026-09-01");
  });
});

describe("rhythmText", () => {
  it("rounds the days and says when it was last bought", () => {
    expect(rhythm(6.6, "2026-10-04")).toBe("7 days, last 3 days ago");
    expect(rhythm(1.2, "2026-10-02")).toBe("day, last yesterday");
    expect(rhythm(7, "2026-10-01")).toBe("7 days, last today");
    expect(rhythm(null, "2026-10-04")).toBeNull();
  });
});
