import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { TO_BUDGET } from "#categories/options";
import { BudgetWriteSchema } from "./writes.ts";
import type { BudgetWrite } from "./writes.ts";

const month = Schema.String;

const named = { category: Schema.String, name: Schema.String };

export const AmountRequestSchema = UiSchema.TaggedEnum({
  Transferring: { month, ...named, balance: Schema.Finite },
  Covering: { month, ...named },
  Assigning: { month, toBudget: Schema.Finite },
  Holding: { month, toBudget: Schema.Finite },
  CoveringBudgeting: { month },
});

export type AmountRequest = typeof AmountRequestSchema.Type;

export interface AmountForm {
  readonly title: string;
  readonly description?: string;
  readonly submit: string;
  readonly amount: number | null;
  readonly category: {
    readonly label: string;
    readonly toBudget: boolean;
    readonly exclude?: string;
  } | null;
}

export const amountForm = (request: AmountRequest): AmountForm =>
  AmountRequestSchema.match(request, {
    Transferring: ({ balance, category, name }) => ({
      title: `Transfer from ${name}`,
      submit: "Transfer",
      amount: balance,
      category: { label: "To", toBudget: true, exclude: category },
    }),
    Covering: ({ category, name }) => ({
      title: `Cover ${name}'s overspending`,
      description: "The whole overspending is covered from the category you pick.",
      submit: "Cover",
      amount: null,
      category: { label: "From", toBudget: true, exclude: category },
    }),
    Assigning: ({ toBudget }) => ({
      title: "Move to a category",
      submit: "Move",
      amount: toBudget,
      category: { label: "To", toBudget: false },
    }),
    Holding: ({ toBudget }) => ({
      title: "Hold for next month",
      description: "Held money leaves this month's To Budget and arrives in next month's.",
      submit: "Hold",
      amount: toBudget,
      category: null,
    }),
    CoveringBudgeting: () => ({
      title: "Cover overbudgeting",
      description: "The overbudgeted amount comes out of the category you pick.",
      submit: "Cover",
      amount: null,
      category: { label: "From", toBudget: false },
    }),
  });

export interface AmountAnswer {
  readonly amount: number | null;
  readonly category: string | null;
}

export const amountWrite = (
  request: AmountRequest,
  { amount, category }: AmountAnswer,
): BudgetWrite | null => {
  const isPositive = amount !== null && amount > 0;

  return AmountRequestSchema.match(request, {
    Transferring: ({ category: from, month: at }) =>
      isPositive && category !== null
        ? BudgetWriteSchema.Move({ month: at, from, to: category, amount })
        : null,
    Covering: ({ category: overspent, month: at }) =>
      category === null
        ? null
        : BudgetWriteSchema.CoverSpending({ month: at, category: overspent, from: category }),
    Assigning: ({ month: at }) =>
      isPositive && category !== null
        ? BudgetWriteSchema.Move({ month: at, from: TO_BUDGET, to: category, amount })
        : null,
    Holding: ({ month: at }) => (isPositive ? BudgetWriteSchema.Hold({ month: at, amount }) : null),
    CoveringBudgeting: ({ month: at }) =>
      category === null ? null : BudgetWriteSchema.CoverBudgeting({ month: at, category }),
  });
};
