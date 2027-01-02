import type { Account, Book } from "@reeve/contract";
import type { BankLink } from "@reeve/contract/catalog";
import { Landmark, Plus } from "@reeve/ui/icons";
import type { MenuEntry, MenuGroup } from "@reeve/ui/menu";
import { money } from "#books/format";
import { inApp } from "#routes";
import { bankProblem } from "./bank-problem.ts";
import { UNCATEGORIZED, VIEWS } from "./scope.ts";

export const ADD_ACCOUNT = "menu:add-account";

export const BANK_CONNECTIONS = "menu:bank-connections";

interface ScopeMenuInput {
  readonly book: Book;
  readonly accounts: readonly Account[];
  readonly links: readonly BankLink[];
  readonly shown: string;
}

const totalOf = (accounts: readonly Account[]) =>
  accounts.reduce((sum, { balance }) => sum + balance, 0);

export const scopeMenu = ({ accounts, book, links, shown }: ScopeMenuInput): MenuGroup[] => {
  const live = accounts.filter(({ closed }) => !closed);
  const problems = new Map(links.map((link) => [link.account, bankProblem(link)]));
  const entry = (value: string, label: string, amount?: number): MenuEntry => ({
    value,
    label,
    kind: "radio",
    checked: value === shown,
    hint: amount === undefined ? undefined : money(book, amount),
    hintTone: amount !== undefined && amount < 0 ? "negative" : "plain",
  });
  const view = (name: keyof typeof VIEWS, of: readonly Account[]) =>
    entry(name, VIEWS[name].title, totalOf(of));
  const named = (account: Account): MenuEntry => ({
    ...entry(account.id, account.name, account.closed ? undefined : account.balance),
    warning: problems.get(account.id),
  });

  const group = (
    label: string,
    of: readonly Account[],
    name?: keyof typeof VIEWS,
  ): readonly MenuGroup[] =>
    of.length === 0
      ? []
      : [
          {
            id: label,
            label,
            items: [...(name === undefined ? [] : [view(name, of)]), ...of.map(named)],
          },
        ];

  return [
    {
      id: "shown",
      label: "Accounts shown",
      items: [
        view("all", live),
        ...(shown === UNCATEGORIZED ? [entry(UNCATEGORIZED, "Uncategorized")] : []),
      ],
    },
    ...group(
      "For budget",
      live.filter(({ onBudget }) => onBudget),
      "budgeted",
    ),
    ...group(
      "Off budget",
      live.filter(({ onBudget }) => !onBudget),
      "offbudget",
    ),
    ...group(
      "Closed",
      accounts.filter(({ closed }) => closed),
    ),
    {
      id: "actions",
      separated: true,
      items: [
        { value: ADD_ACCOUNT, label: "Add account…", icon: Plus },
        {
          value: BANK_CONNECTIONS,
          label: "Bank connections",
          icon: Landmark,
          href: inApp("/settings/banks"),
        },
      ],
    },
  ];
};
