import type { BudgetMonth, BudgetView, EnvelopeSummary, TrackingSummary } from "@reeve/contract";
import { daysInMonth, monthOf } from "@reeve/contract/rules";
import { plural } from "#components/plural";

export type Tone = "positive" | "negative" | "neutral";

export type Part =
  | { readonly text: string; readonly tone?: Tone }
  | { readonly money: number; readonly tone?: Tone };

export interface Insight {
  readonly verdict: string;
  readonly tone: Tone;
  readonly sentence: readonly Part[];
}

export interface CategoryPace {
  readonly id: string;
  readonly name: string;
  readonly spent: number;
  readonly budgeted: number;
  readonly percent: number | null;
  readonly over: boolean;
}

export const categoryPaces = (view: BudgetView, month: BudgetMonth): readonly CategoryPace[] => {
  const names = new Map(
    view.groups
      .filter(({ isIncome }) => !isIncome)
      .flatMap(({ categories }) => categories)
      .map(({ id, name }) => [id, name]),
  );

  return month.categories
    .flatMap(({ balance, budgeted, id, spent: signed }) => {
      const name = names.get(id);
      const spent = signed === 0 ? 0 : -signed;

      return name === undefined || (budgeted === 0 && spent === 0)
        ? []
        : [
            {
              id,
              name,
              spent,
              budgeted,
              percent: budgeted > 0 ? Math.round((spent / budgeted) * 100) : null,
              over: balance < 0,
            },
          ];
    })
    .toSorted((a, b) => b.budgeted - a.budgeted || b.spent - a.spent);
};

export const daysLeft = (day: string) => daysInMonth(monthOf(day)) - Number(day.slice(8));

const waiting = (toBudget: number): readonly Part[] => {
  if (toBudget > 0) {
    return [{ money: toBudget, tone: "positive" }, { text: " is still waiting to be budgeted." }];
  }

  return toBudget < 0
    ? [
        { text: "You have budgeted " },
        { money: -toBudget, tone: "negative" },
        { text: " more than you have." },
      ]
    : [{ text: "All of your money has a job." }];
};

const plannedInsight = (summary: TrackingSummary, leftWords: string): Insight => {
  const under = summary.spent >= summary.budgetedExpenses;

  return {
    verdict: under ? "under budget" : "over budget",
    tone: under ? "positive" : "negative",
    sentence: [
      { text: "You have spent " },
      { money: -summary.spent },
      { text: " of the " },
      { money: -summary.budgetedExpenses },
      { text: ` you planned, with ${leftWords}. So far you have saved ` },
      { money: summary.saved, tone: summary.saved < 0 ? "negative" : "positive" },
      { text: "." },
    ],
  };
};

const overspentInsight = (
  overspent: readonly CategoryPace[],
  worst: CategoryPace,
  toBudget: number,
): Insight => ({
  verdict: "over budget",
  tone: "negative",
  sentence: [
    {
      text: `${overspent.length === 1 ? "1 category is" : `${overspent.length} categories are`} overspent, led by ${worst.name} at `,
    },
    { money: worst.spent - worst.budgeted, tone: "negative" },
    { text: " over. " },
    ...waiting(toBudget),
  ],
});

const envelopeInsight = (
  summary: EnvelopeSummary,
  paces: readonly CategoryPace[],
  leftWords: string,
): Insight => {
  const overspent = paces
    .filter(({ over }) => over)
    .toSorted((a, b) => a.budgeted - a.spent - (b.budgeted - b.spent));

  const [worst] = overspent;

  if (worst !== undefined) {
    return overspentInsight(overspent, worst, summary.toBudget);
  }

  const budgeted = -summary.totalBudgeted;

  if (budgeted === 0) {
    return {
      verdict: "not budgeted yet",
      tone: "neutral",
      sentence: [{ text: "Nothing is budgeted this month. " }, ...waiting(summary.toBudget)],
    };
  }

  const spent = -summary.totalSpent;

  return {
    verdict: "under budget",
    tone: "positive",
    sentence: [
      { text: "You have spent " },
      { money: spent },
      { text: " of the " },
      { money: budgeted },
      { text: ` budgeted, ${Math.round((spent / budgeted) * 100)}%, with ${leftWords}. ` },
      ...waiting(summary.toBudget),
    ],
  };
};

export const monthInsight = (view: BudgetView, month: BudgetMonth, day: string): Insight => {
  const leftWords = `${plural(daysLeft(day), "day")} to go`;
  const { summary } = month;

  return summary.type === "tracking"
    ? plannedInsight(summary, leftWords)
    : envelopeInsight(summary, categoryPaces(view, month), leftWords);
};
