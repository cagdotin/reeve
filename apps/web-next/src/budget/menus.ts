import type { BudgetCategoryMonth, BudgetMonth, Category, EnvelopeSummary } from "@reeve/contract";
import { monthName } from "@reeve/contract/targets";
import { AmountRequestSchema } from "./amounts.ts";
import type { AmountRequest } from "./amounts.ts";
import { BUDGET_ACTIONS } from "./actions.ts";
import { BudgetAskSchema } from "./ask.ts";
import type { BudgetAsk } from "./ask.ts";
import { BudgetWriteSchema } from "./writes.ts";
import type { BudgetWrite } from "./writes.ts";

export interface AskItem {
  readonly label: string;
  readonly checked?: boolean;
  readonly ask: BudgetAsk | null;
}

export interface AskGroup {
  readonly id: string;
  readonly label?: string;
  readonly items: readonly AskItem[];
}

const writing = (label: string, write: BudgetWrite): AskItem => ({
  label,
  ask: BudgetAskSchema.Write({ write }),
});

const asking = (label: string, request: AmountRequest): AskItem => ({
  label,
  ask: BudgetAskSchema.Amount({ request }),
});

const actionItems = (month: string, category: string | null): readonly AskItem[] =>
  BUDGET_ACTIONS.map(({ label, value }) =>
    writing(label, BudgetWriteSchema.RunAction({ month, action: value, category })),
  );

export const categoryMenu = (month: string, { id, name }: Category): readonly AskGroup[] => [
  { id: "actions", label: `${name}, ${monthName(month)}`, items: actionItems(month, id) },
];

export const monthMenu = ({ month, summary }: BudgetMonth): readonly AskGroup[] => [
  {
    id: "actions",
    label: `Every category in ${monthName(month)}`,
    items: actionItems(month, null),
  },
  {
    id: "targets",
    items: [
      writing("Apply budget targets", BudgetWriteSchema.ApplyTargets({ month })),
      writing("Overwrite with budget targets", BudgetWriteSchema.OverwriteWithTargets({ month })),
      ...(summary.type === "envelope"
        ? [writing("End of month cleanup", BudgetWriteSchema.CleanUp({ month }))]
        : []),
      writing("Check targets", BudgetWriteSchema.CheckTargets()),
    ],
  },
];

export const toBudgetMenu = (
  month: string,
  { hold, toBudget }: Pick<EnvelopeSummary, "hold" | "toBudget">,
): readonly AskGroup[] => [
  {
    id: "to-budget",
    items: [
      ...(toBudget > 0
        ? [
            asking("Move to a category", AmountRequestSchema.Assigning({ month, toBudget })),
            asking("Hold for next month", AmountRequestSchema.Holding({ month, toBudget })),
          ]
        : []),
      ...(hold > 0
        ? [writing("Reset next month's buffer", BudgetWriteSchema.ReleaseHold({ month }))]
        : []),
      ...(toBudget < 0
        ? [asking("Cover from a category", AmountRequestSchema.CoveringBudgeting({ month }))]
        : []),
      ...(toBudget === 0 && hold === 0 ? [{ label: "Nothing left to budget", ask: null }] : []),
    ],
  },
];

export interface BalanceFacts {
  readonly month: string;
  readonly category: Pick<Category, "id" | "name">;
  readonly cell: Pick<BudgetCategoryMonth, "balance" | "carryover">;
}

export const balanceMoves = ({ category, cell, month }: BalanceFacts): readonly AskItem[] => {
  const named = { month, category: category.id, name: category.name };

  if (cell.balance === 0) {
    return [];
  }

  return [
    cell.balance > 0
      ? asking(
          "Transfer to another category",
          AmountRequestSchema.Transferring({ ...named, balance: cell.balance }),
        )
      : asking("Cover overspending", AmountRequestSchema.Covering(named)),
  ];
};

export const rollover = ({ category, cell, month }: BalanceFacts): BudgetAsk =>
  BudgetAskSchema.Write({
    write: BudgetWriteSchema.RollOver({
      month,
      category: category.id,
      carryover: !cell.carryover,
    }),
  });

export const balanceMenu = (facts: BalanceFacts, tracking: boolean): readonly AskGroup[] => [
  {
    id: "balance",
    items: [
      ...(tracking ? [] : balanceMoves(facts)),
      {
        label: "Rollover overspending",
        checked: facts.cell.carryover,
        ask: rollover(facts),
      },
    ],
  },
];
