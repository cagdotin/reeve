import type { BudgetMonth, BudgetView, EnvelopeSummary } from "@reeve/contract";
import { describe, expect, it } from "@effect/vitest";
import { categoryPaces, daysLeft, monthInsight } from "./insight.ts";
import type { Part } from "./insight.ts";

const DAY = "2026-11-04";

const named = (id: string, name: string) => ({
  id,
  groupId: "g",
  parentId: null,
  name,
  isIncome: false,
  sortOrder: 0,
  notes: null,
  description: null,
  hidden: false,
});

const group = (
  id: string,
  isIncome: boolean,
  categories: BudgetView["groups"][number]["categories"],
) => ({
  id,
  name: id,
  isIncome,
  hidden: false,
  sortOrder: 0,
  notes: null,
  description: null,
  categories,
});

const amounts = (id: string, budgeted: number, spent: number, balance: number) => ({
  id,
  budgeted,
  spent,
  balance,
  carryover: false,
  goal: null,
  longGoal: null,
  total: { budgeted, spent, balance },
});

const envelope = (fields: Partial<EnvelopeSummary> = {}): BudgetMonth["summary"] => ({
  type: "envelope",
  income: 0,
  fromLastMonth: 0,
  lastMonthOverspent: 0,
  totalBudgeted: 0,
  hold: 0,
  toBudget: 0,
  totalSpent: 0,
  totalBalance: 0,
  ...fields,
});

const month = (
  categories: BudgetMonth["categories"],
  summary: BudgetMonth["summary"],
): BudgetMonth => ({ month: "2026-11", categories, groups: [], summary, note: null });

const view: BudgetView = {
  budgetType: "envelope",
  range: { start: "2026-01", end: "2027-12" },
  groups: [
    group("living", false, [named("food", "Food"), named("fun", "Fun")]),
    group("income", true, [named("pay", "Pay")]),
  ],
  months: [],
  uncategorized: { count: 0, amount: 0 },
};

const words = (sentence: readonly Part[]) =>
  sentence.map((part) => ("money" in part ? `<${part.money}>` : part.text)).join("");

const insight = (at: BudgetMonth) => monthInsight(view, at, DAY);

describe("monthInsight", () => {
  it("names the worst overspent category and how far over it is", () => {
    const result = insight(
      month(
        [amounts("food", 100, -150, -50), amounts("fun", 100, -300, -200)],
        envelope({ totalBudgeted: -200, totalSpent: -450 }),
      ),
    );

    expect(result.verdict).toBe("over budget");
    expect(words(result.sentence)).toBe(
      "2 categories are overspent, led by Fun at <200> over. All of your money has a job.",
    );
  });

  it("says what share is spent and how many days are left when under budget", () => {
    const result = insight(
      month(
        [amounts("food", 400, -100, 300)],
        envelope({ toBudget: 50, totalBudgeted: -400, totalSpent: -100 }),
      ),
    );

    expect(result.verdict).toBe("under budget");
    expect(words(result.sentence)).toBe(
      "You have spent <100> of the <400> budgeted, 25%, with 26 days to go. <50> is still waiting to be budgeted.",
    );
  });

  it("does not call an empty month under budget", () => {
    const result = insight(month([], envelope({ toBudget: -900 })));

    expect(result.verdict).toBe("not budgeted yet");
    expect(words(result.sentence)).toBe(
      "Nothing is budgeted this month. You have budgeted <900> more than you have.",
    );
  });

  it("measures a tracking budget against its plan and says what was saved", () => {
    const result = insight(
      month([], {
        type: "tracking",
        budgetedIncome: 1000,
        income: 1000,
        budgetedExpenses: -600,
        spent: -700,
        budgetedSaved: 400,
        saved: -50,
      }),
    );

    expect([result.verdict, result.tone]).toEqual(["over budget", "negative"]);
    expect(words(result.sentence)).toBe(
      "You have spent <700> of the <600> you planned, with 26 days to go. So far you have saved <-50>.",
    );
  });
});

describe("daysLeft", () => {
  it("counts to the month's last day, leap years included", () => {
    expect(["2028-02-28", "2026-02-28", "2026-12-01"].map(daysLeft)).toEqual([1, 0, 30]);
  });
});

describe("categoryPaces", () => {
  it("leaves out income and idle categories, fullest budget first", () => {
    const paces = categoryPaces(
      view,
      month(
        [amounts("pay", 0, 500, 0), amounts("fun", 0, 0, 0), amounts("food", 200, -50, 150)],
        envelope(),
      ),
    );

    expect(paces).toEqual([
      { id: "food", name: "Food", spent: 50, budgeted: 200, percent: 25, over: false },
    ]);
  });

  it("has no percent for a category nothing is budgeted to", () => {
    const paces = categoryPaces(view, month([amounts("fun", 0, -70, -70)], envelope()));

    expect(paces.map(({ over, percent }) => [percent, over])).toEqual([[null, true]]);
  });
});
