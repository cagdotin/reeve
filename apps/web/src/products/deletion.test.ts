import { describe, expect, it } from "vitest";
import { deleteConsequences, deleteFacts } from "./deletion.ts";

describe("deleteConsequences", () => {
  it("says what happens to lines, aliases and kinds", () => {
    const text = deleteConsequences({
      purchases: 3,
      kindLines: 0,
      changes: [],
      autoApply: false,
      aliases: 2,
      kinds: 1,
      count: 1,
      parent: "Dairy things",
    }).join(" ");
    expect(text).toContain("3 purchase lines stay on their receipts");
    expect(text).toContain("back to the unassigned lines");
    expect(text).toContain("price history goes");
    expect(text).toContain("2 aliases are deleted");
    expect(text).toContain("1 kind under it moves up to Dairy things");
    expect(text).toContain("You can undo this");
  });
  it("says so when nothing uses it", () => {
    const text = deleteConsequences({
      purchases: 0,
      kindLines: 0,
      changes: [],
      autoApply: false,
      aliases: 0,
      kinds: 0,
      count: 1,
      parent: null,
    }).join(" ");
    expect(text).toContain("No receipt line uses it");
    expect(text).not.toContain("alias");
  });
});

const row = (
  id: string,
  parentId: string | null,
  itemCategoryId: string | null,
  totalPurchases: number,
) => ({
  id,
  name: id,
  parentId,
  itemCategoryId,
  totalPurchases,
  aliases: [],
  rejectedAliases: 0,
});

describe("deleteConsequences follows the engine", () => {
  const names = new Map([
    ["food", "Food"],
    ["general", "General"],
  ]);

  const say = (
    rows: readonly ReturnType<typeof row>[],
    ids: readonly string[],
    autoApply: boolean,
  ) => deleteConsequences({ ...deleteFacts(rows, ids, names), autoApply }).join(" ");

  const chain = [
    row("Grand", null, "general", 0),
    row("Mid", "Grand", "food", 0),
    row("Kind", "Mid", "food", 2),
  ];

  it("counts a kind's lines, and says their category changes", () => {
    const text = say(chain, ["Mid"], true);
    expect(text).not.toContain("No receipt line");
    expect(text).toContain("2 purchase lines on its kinds stay on those kinds");
    expect(text).toContain("changes from Food to General");
  });

  it("says an applied receipt stays, and with auto-apply on that a ready one is applied", () => {
    for (const auto of [true, false]) {
      expect(say(chain, ["Mid"], auto)).toContain("already applied keeps its categories");
    }
    expect(say(chain, ["Mid"], true)).toContain("one that this makes ready is applied");
    expect(say(chain, ["Mid"], false)).not.toContain("makes ready");
  });

  it("says a kind loses the category with nothing above", () => {
    const rows = [row("Mid", null, "food", 0), row("Kind", "Mid", "food", 2)];
    for (const auto of [true, false]) {
      const text = say(rows, ["Mid"], auto);
      expect(text).toContain("loses Food");
      expect(text).toContain("already applied keeps its categories");
      expect(text).not.toContain("makes ready");
    }
  });

  it("says nothing of categories when deleting does not change one", () => {
    const rows = [
      row("Grand", null, "food", 0),
      row("Mid", "Grand", "food", 0),
      row("Kind", "Mid", "food", 2),
      row("Own", "Mid", "general", 3),
    ];
    const text = say(rows, ["Mid"], true);
    expect(text).toContain("5 purchase lines on its kinds");
    expect(text).not.toContain("changes from");
    expect(text).not.toContain("split");
  });

  it("treats a selected kind's lines as its own, and looks past a selected parent", () => {
    const rows = [...chain, row("Leaf", "Kind", "food", 3)];
    const facts = deleteFacts(rows, ["Mid", "Kind"], names);
    expect(facts.purchases).toBe(2);
    expect(facts.kindLines).toBe(3);
    expect(facts.changes).toEqual([{ lines: 3, from: "Food", to: "General" }]);
    expect(facts.kinds).toBe(1);
  });

  it("counts rejected aliases too, since they go as well", () => {
    const rows = [
      { ...row("Milk", null, null, 0), aliases: ["milch"], rejectedAliases: 2 },
      { ...row("Oat", "Milk", null, 0), aliases: ["hafer"], rejectedAliases: 4 },
    ];
    expect(deleteFacts(rows, ["Milk"], names).aliases).toBe(3);
  });

  it("says its own lines' splits stay", () => {
    const rows = [row("Mid", "Grand", "food", 4), row("Grand", null, "general", 0)];
    const text = say(rows, ["Mid"], true);
    expect(text).toContain("4 purchase lines stay on their receipts");
    expect(text).toContain("already applied keeps its categories and its split");
  });
  it("says no line uses it only when none does", () => {
    expect(say([row("Bare", null, null, 0)], ["Bare"], true)).toContain("No receipt line uses it");
  });
});
