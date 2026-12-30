import { describe, expect, it } from "@effect/vitest";
import { dueWithin, nothingDue } from "./worklists.ts";

describe("dueWithin", () => {
  it("lists what falls due in the days asked for, soonest first", () => {
    const rows = ["2026-12-05", "2026-11-30", "2026-12-01", "2026-12-06"].map((date) => ({ date }));
    const upcoming = { days: 5, limit: 2, today: "2026-11-30" };

    expect(dueWithin(rows, upcoming)).toEqual([{ date: "2026-11-30" }, { date: "2026-12-01" }]);
    expect(dueWithin(rows, { ...upcoming, limit: 9 })).toHaveLength(3);
  });

  it("names the days when nothing is due", () => {
    expect([nothingDue(1), nothingDue(31)]).toEqual([
      "Nothing due in the next day.",
      "Nothing due in the next 31 days.",
    ]);
  });
});
