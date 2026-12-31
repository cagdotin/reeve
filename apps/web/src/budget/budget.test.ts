import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { toggled } from "#components/insights";
import { lineOf } from "#register/phone-line";
import { book, budgetCell, budgetMonth, category, categoryGroup } from "#testing/fixtures";
import { AmountRequestSchema, amountForm, amountWrite } from "./amounts.ts";
import { categoryActions, groupActions } from "./card-actions.ts";
import { categoryFigure, figureLead, figureNote, figureTitle, groupFigure } from "./figure.ts";
import { everythingFolded, isAnyFolded, readFolded, UNFOLDED, writeFolded } from "./folding.ts";
import { balanceMenu, monthMenu, toBudgetMenu } from "./menus.ts";
import { monthsLabel, reachOf, savedMonthCount, targetMonth } from "./months.ts";
import { categoryLine } from "./phone.ts";
import { treeRows } from "./tree.ts";
import { viewMenu } from "./view-menu.ts";
import { BudgetWriteSchema } from "./writes.ts";

const MONTH = "2026-07";

const food = category("food", "usual");

const usual = categoryGroup("usual", [
  food,
  category("snacks", "usual", "food"),
  category("chips", "usual", "snacks"),
  category("rent", "usual"),
]);

const income = categoryGroup("income", [category("salary", "income")]);

const labels = (groups: readonly { readonly items: readonly { readonly label: string }[] }[]) =>
  groups.flatMap(({ items }) => items.map(({ label }) => label));

describe("the rows of a group", () => {
  it("nest by level and fold away everything below a folded parent", () => {
    expect(treeRows(usual, false, []).map(({ level }) => level)).toStrictEqual([0, 1, 2, 0]);
    expect(treeRows(usual, false, ["food"]).map((row) => row.category.id)).toStrictEqual([
      "food",
      "rent",
    ]);
  });

  it("leave out a hidden category with its subcategories, until hidden ones are shown", () => {
    const hidden = categoryGroup("usual", [
      { ...food, hidden: true },
      category("snacks", "usual", "food"),
      category("rent", "usual"),
    ]);
    expect(treeRows(hidden, false, []).map((row) => row.category.id)).toStrictEqual(["rent"]);
    expect(treeRows(hidden, true, [])).toHaveLength(3);
  });
});

describe("folding", () => {
  it("reads back what it saved, and nothing from a broken preference", () => {
    fc.assert(
      fc.property(fc.array(fc.string()), (ids) => {
        expect(readFolded(writeFolded(ids))).toStrictEqual(ids);
      }),
    );
    expect(["{", "null", null].map(readFolded)).toStrictEqual([[], [], []]);
    expect(readFolded('["a",1]')).toStrictEqual(["a"]);
  });

  it("toggles one row, and folds or unfolds everything", () => {
    expect(toggled(toggled([], "a"), "a")).toStrictEqual([]);
    expect(everythingFolded([usual])).toStrictEqual({
      groups: ["usual"],
      rows: ["food", "snacks"],
    });
    expect(isAnyFolded(UNFOLDED, [usual])).toBe(false);
    expect(isAnyFolded({ groups: ["gone"], rows: ["snacks"] }, [usual])).toBe(true);
    expect(isAnyFolded({ groups: ["gone"], rows: [] }, [usual])).toBe(false);
  });
});

describe("the months shown", () => {
  it("are one to three, and one for anything else saved", () => {
    expect([null, "2", "3", "0", "4", "x"].map(savedMonthCount)).toStrictEqual([1, 2, 3, 1, 1, 1]);
  });
  it("stop at the ends of the budget's range", () => {
    const range = { start: "2026-01", end: "2026-12" };
    expect(reachOf(range, "2026-01", 1)).toStrictEqual({ canGoBack: false, canGoForward: true });
    expect(reachOf(range, "2026-10", 3)).toStrictEqual({ canGoBack: true, canGoForward: false });
    expect(reachOf(undefined, "2026-10", 3).canGoForward).toBe(true);
  });

  it("are named from the first to the last", () => {
    expect(monthsLabel("2026-12", 1)).toBe("December 2026");
    expect(monthsLabel("2026-12", 2)).toBe("December 2026 – January 2027");
  });

  it("budget a target in this month when it is shown, else in the first", () => {
    expect(targetMonth(["2026-06", MONTH], MONTH)).toBe(MONTH);
    expect(targetMonth(["2026-08", "2026-09"], MONTH)).toBe("2026-08");
  });

  it("are chosen in the view menu, which a phone does without", () => {
    const facts = {
      phone: false,
      count: 2,
      showHidden: false,
      anyFolded: true,
      canGoBack: true,
      canGoForward: true,
    };
    expect(labels(viewMenu(facts))).toContain("2 months");
    expect(labels(viewMenu({ ...facts, phone: true }))).toStrictEqual([
      "Previous month",
      "This month",
      "Next month",
      "Show hidden categories",
      "Expand all",
    ]);
  });
});

describe("a figure's records", () => {
  it("cover a category with all its subcategories, and a group with all of its own", () => {
    const parent = categoryFigure(usual, food, MONTH);
    expect(parent.categories).toStrictEqual(["food", "snacks", "chips"]);
    expect(groupFigure(usual, MONTH).categories).toHaveLength(4);
    expect(figureTitle(parent)).toBe("food · July 2026");
    expect(figureLead(parent)).toBe("Spent from food and its subcategories in July 2026: ");
    expect(figureLead(groupFigure(income, MONTH))).toBe(
      "Received in the income group in July 2026: ",
    );
    expect(figureNote(parent)).toContain("only its lines in food,");
  });
});

const offeredFor = (toBudget: number, hold: number) =>
  labels(toBudgetMenu(MONTH, { toBudget, hold }));

const offeredOn = (balance: number, tracking: boolean) =>
  labels(
    balanceMenu({ month: MONTH, category: food, cell: budgetCell("food", { balance }) }, tracking),
  );

describe("the month's menus", () => {
  it("offer what To Budget allows", () => {
    expect(offeredFor(100, 0)).toStrictEqual(["Move to a category", "Hold for next month"]);
    expect(offeredFor(0, 50)).toStrictEqual(["Reset next month's buffer"]);
    expect(offeredFor(-1, 0)).toStrictEqual(["Cover from a category"]);
    expect(offeredFor(0, 0)).toStrictEqual(["Nothing left to budget"]);
  });

  it("clean up only an envelope budget", () => {
    const tracked = budgetMonth(MONTH, {
      summary: {
        type: "tracking",
        budgetedIncome: 0,
        income: 0,
        budgetedExpenses: 0,
        spent: 0,
        budgetedSaved: 0,
        saved: 0,
      },
    });
    expect(labels(monthMenu(budgetMonth(MONTH)))).toContain("End of month cleanup");
    expect(labels(monthMenu(tracked))).not.toContain("End of month cleanup");
  });

  it("transfer a balance, cover a negative one, and only roll over in a tracking budget", () => {
    expect(offeredOn(5, false)).toStrictEqual([
      "Transfer to another category",
      "Rollover overspending",
    ]);
    expect(offeredOn(-5, false)).toStrictEqual(["Cover overspending", "Rollover overspending"]);
    expect(offeredOn(0, false)).toStrictEqual(["Rollover overspending"]);
    expect(offeredOn(5, true)).toStrictEqual(["Rollover overspending"]);
  });
});

describe("moving money", () => {
  const named = { month: MONTH, category: "food", name: "Food" };
  const transfer = AmountRequestSchema.Transferring({ ...named, balance: 500 });
  it("suggests the balance and leaves the category itself out", () => {
    expect(amountForm(transfer)).toStrictEqual({
      title: "Transfer from Food",
      submit: "Transfer",
      amount: 500,
      category: { label: "To", toBudget: true, exclude: "food" },
    });
  });

  it("waits for an amount above zero and a category", () => {
    expect(amountWrite(transfer, { amount: 0, category: "rent" })).toBeNull();
    expect(amountWrite(transfer, { amount: null, category: "rent" })).toBeNull();
    expect(amountWrite(transfer, { amount: 5, category: null })).toBeNull();
    expect(amountWrite(transfer, { amount: 5, category: "rent" })).toStrictEqual(
      BudgetWriteSchema.Move({ month: MONTH, from: "food", to: "rent", amount: 5 }),
    );
  });

  it("moves To Budget's money, holds it, and covers what is missing", () => {
    const toBudget = 900;
    const assigned = amountWrite(AmountRequestSchema.Assigning({ month: MONTH, toBudget }), {
      amount: 900,
      category: "rent",
    });

    const held = amountWrite(AmountRequestSchema.Holding({ month: MONTH, toBudget }), {
      amount: 100,
      category: null,
    });

    const covered = amountWrite(AmountRequestSchema.Covering(named), {
      amount: null,
      category: "rent",
    });
    expect(assigned).toStrictEqual(
      BudgetWriteSchema.Move({ month: MONTH, from: "to-budget", to: "rent", amount: 900 }),
    );
    expect(held).toStrictEqual(BudgetWriteSchema.Hold({ month: MONTH, amount: 100 }));
    expect(covered).toStrictEqual(
      BudgetWriteSchema.CoverSpending({ month: MONTH, category: "food", from: "rent" }),
    );
  });
});

describe("a row's card", () => {
  const facts = {
    category: food,
    group: usual,
    level: 0,
    maxDepth: 2,
    months: [MONTH, "2026-08"],
    month: MONTH,
    canTarget: true,
    targeted: false,
  };
  const namesOf = (changes: Partial<typeof facts>) =>
    categoryActions({ ...facts, ...changes }).map(({ label }) => label);
  it("nests down to the book's depth and applies targets to every month shown", () => {
    expect(namesOf({})).toStrictEqual([
      "Edit…",
      "Add subcategory",
      "Set a target…",
      "Apply targets to July 2026",
      "Apply targets to August 2026",
      "Hide",
      "Delete",
    ]);
    expect(namesOf({ level: 1 })).not.toContain("Add subcategory");
    expect(namesOf({ canTarget: false })).toStrictEqual([
      "Edit…",
      "Add subcategory",
      "Hide",
      "Delete",
    ]);
  });

  it("cannot hide or delete the income group", () => {
    expect(groupActions(income, [MONTH]).afterNote).toStrictEqual([]);
    expect(groupActions(usual, [MONTH]).afterNote.map(({ label }) => label)).toStrictEqual([
      "Apply targets to July 2026",
      "Hide",
      "Delete",
    ]);
  });
});

describe("a phone's lines", () => {
  it("say a category's figures in one breath", () => {
    const cell = budgetCell("food", { budgeted: 25_000, spent: -1234, balance: 23_766 });
    expect(categoryLine(book, { name: "Food", income: false, cell })).toBe(
      "Food: budgeted 250.00, spent -12.34, balance 237.66",
    );
    expect(categoryLine(book, { name: "Pay", income: true, cell: { ...cell, spent: 5 } })).toBe(
      "Pay: received 0.05",
    );
  });

  it("name a transaction by its payee, a transfer by its account", () => {
    const row = { accountName: "Checking", notes: "", payee: null } as const;
    expect(
      lineOf({ ...row, counterpart: { kind: "transfer", id: "s", name: "Savings" } }, true).title,
    ).toBe("Transfer: Savings");
    expect(
      lineOf(
        { ...row, payee: "Billa", notes: "weekly", counterpart: { kind: "split", count: 2 } },
        true,
      ),
    ).toStrictEqual({ title: "Billa", what: "Split (2)", detail: "Checking · weekly" });
    expect(lineOf({ ...row, counterpart: { kind: "uncategorized" } }, true).title).toBe("No payee");
  });
});
