import { describe, expect, it } from "vitest";
import { groupLines, matchesLine } from "./lines.ts";

const line = (id: string, text: string, payeeId: string | null, lineTotal = 100) => ({
  id,
  text,
  code: null,
  date: "2026-10-01",
  lineTotal,
  payeeId,
  payee: payeeId,
  suggestions: [],
});

describe("groupLines", () => {
  it("folds lines printed alike at one store, and keeps the newest", () => {
    const groups = groupLines([
      line("new", "PFAND", "Hofer", 25),
      line("other", "Milk", "Hofer"),
      line("old", " pfand ", "Hofer", 75),
      line("elsewhere", "PFAND", "Billa"),
    ]);

    expect(groups.map((group) => [group.line.id, group.lines, group.total])).toEqual([
      ["new", 2, 100],
      ["other", 1, 100],
      ["elsewhere", 1, 100],
    ]);
  });
  it("searches text, store and code", () => {
    expect(matchesLine(line("a", "PFAND", "Hofer"), "hof")).toBe(true);
    expect(matchesLine(line("a", "PFAND", "Hofer"), "zzz")).toBe(false);
  });
});
