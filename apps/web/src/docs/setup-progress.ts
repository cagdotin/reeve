import type { Account, BudgetView } from "@reeve/contract";
import type { BankStatus } from "@reeve/contract/catalog";
import { docPath } from "./doc-paths.ts";

interface SetupStep {
  readonly id: string;
  readonly done: boolean;
  readonly label: string;
  readonly detail: string;
  readonly to: string;
}

interface SetupFacts {
  readonly accounts: readonly Pick<Account, "id">[];
  readonly bank: Pick<BankStatus, "links">;
  readonly budget: Pick<BudgetView, "months">;
}

const counted = (count: number, one: string, none: string) => {
  if (count === 0) {
    return none;
  }
  return count === 1 ? `1 ${one}` : `${count} ${one}s`;
};

export const setupSteps = ({ accounts, bank, budget }: SetupFacts): readonly SetupStep[] => {
  const budgeted = budget.months.some(({ categories }) =>
    categories.some((category) => category.budgeted !== 0),
  );
  return [
    {
      id: "accounts",
      done: accounts.length > 0,
      label: "Add an account",
      detail: counted(accounts.length, "account", "None yet"),
      to: docPath("guides/accounts"),
    },
    {
      id: "budget",
      done: budgeted,
      label: "Budget this month",
      detail: budgeted ? "Started" : "Nothing budgeted yet",
      to: docPath("guides/budget"),
    },
    {
      id: "bank",
      done: bank.links.length > 0,
      label: "Connect a bank, if you want to",
      detail: counted(bank.links.length, "linked account", "Optional"),
      to: docPath("guides/connect-a-bank"),
    },
  ];
};
