import type { AppRouteValue } from "#routes";
import { AppRoute } from "#routes";

export type AccountScope = string;

export const VIEWS = {
  all: { title: "All accounts", phrase: "every account", filter: {} },
  budgeted: {
    title: "All budget accounts",
    phrase: "budget accounts",
    filter: { onBudget: true },
  },
  offbudget: {
    title: "All off-budget accounts",
    phrase: "off-budget accounts",
    filter: { onBudget: false },
  },
} as const;

export const UNCATEGORIZED = "uncategorized";

const isView = (scope: string): scope is keyof typeof VIEWS => Object.hasOwn(VIEWS, scope);

const isScoped = AppRoute.isAnyOf(["Payees", "Rules", "Schedules"]);

const isRegister = AppRoute.isAnyOf(["Register"]);

export const shownAt = (route: AppRouteValue): AccountScope => {
  if (isRegister(route)) {
    return route.params.account;
  }

  return isScoped(route) ? (route.search.account ?? "all") : "all";
};

export const scopeAt = (route: AppRouteValue): AccountScope => {
  const shown = shownAt(route);

  return shown === UNCATEGORIZED ? "budgeted" : shown;
};

export const scopeSearch = (scope: AccountScope): { readonly account?: string } =>
  scope === "all" ? {} : { account: scope };

export const scopeInput = (scope: AccountScope) =>
  isView(scope) ? VIEWS[scope].filter : { account: scope };

export const scopedAccount = (scope: AccountScope): string | null => (isView(scope) ? null : scope);

export const scopeTitle = (scope: AccountScope, accountName: string | undefined): string => {
  if (scope === UNCATEGORIZED) {
    return "Uncategorized";
  }

  return isView(scope) ? VIEWS[scope].title : (accountName ?? "Account");
};

export const scopePhrase = (scope: AccountScope, accountName: string | undefined): string =>
  isView(scope) ? VIEWS[scope].phrase : (accountName ?? "this account");

const isRules = AppRoute.isAnyOf(["Rules"]);

const isPayees = AppRoute.isAnyOf(["Payees"]);

const isSchedules = AppRoute.isAnyOf(["Schedules"]);

export const rescoped = (route: AppRouteValue, scope: AccountScope): AppRouteValue => {
  const search = scopeSearch(scope);

  if (isRegister(route)) {
    const { accounts: _accounts, ...kept } = route.search;

    return AppRoute.Register({ params: { account: scope }, search: kept });
  }

  if (isRules(route)) {
    const { payee } = route.search;

    return AppRoute.Rules({ search: payee === undefined ? search : { payee, ...search } });
  }

  if (isPayees(route)) {
    return AppRoute.Payees({ search });
  }

  return isSchedules(route) ? AppRoute.Schedules({ search }) : route;
};
