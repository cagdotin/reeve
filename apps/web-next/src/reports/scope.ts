import type { AccountScope } from "@reeve/contract/catalog";
import { ALL_ACCOUNTS, effectiveScope, sameScope } from "@reeve/contract/rules";

const GROUPS = {
  all: "All accounts",
  budgeted: "Budget accounts",
  offbudget: "Off-budget accounts",
} as const;

interface Named {
  readonly id: string;
  readonly name: string;
}

const counted = (count: number) => (count === 1 ? "1 account" : `${count} accounts`);

export const scopeLabel = (scope: AccountScope, accounts: readonly Named[]): string => {
  if (scope.mode !== "selected") {
    return GROUPS[scope.mode];
  }

  const names = scope.ids.flatMap(
    (id) => accounts.find((account) => account.id === id)?.name ?? [],
  );

  return names.length === scope.ids.length && names.length <= 2
    ? names.join(" and ")
    : counted(scope.ids.length);
};

export const exploredScopeTitle = (scope: AccountScope, accounts: readonly Named[]): string => {
  const label = scopeLabel(scope, accounts);

  return `Showing ${scope.mode === "selected" ? label : label.toLowerCase()} from the widget`;
};

export interface ReportScope {
  readonly scope: AccountScope;
  readonly explored: AccountScope | null;
}

export const reportScope = (
  opened: AccountScope | undefined,
  saved: AccountScope | undefined,
): ReportScope => {
  const scope = effectiveScope({ explored: opened, saved });

  return {
    scope,
    explored: opened === undefined || sameScope(opened, saved ?? ALL_ACCOUNTS) ? null : scope,
  };
};
