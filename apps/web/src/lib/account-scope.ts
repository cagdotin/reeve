import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { REGISTER_ALL } from "./nav.ts";
import { isView, VIEWS } from "./register.ts";
import { inBackground } from "./background.ts";

export type AccountScope = "all" | "budgeted" | "offbudget" | (string & {});

export const scopeAt = (path: string, search: Readonly<Record<string, unknown>>): AccountScope => {
  const register = /^\/accounts\/(?<account>[^/]+)/u.exec(path)?.groups?.account;

  if (register === "uncategorized") {
    return "budgeted";
  }

  if (register !== undefined) {
    return decodeURIComponent(register);
  }

  const { account } = search;

  return typeof account === "string" ? account : "all";
};

export const useAccountScope = (): AccountScope =>
  useRouterState({
    select: ({ location }) => scopeAt(location.pathname, location.search),
  });

export const scopeSearch = (scope: AccountScope): { account?: string } =>
  scope === "all" ? {} : { account: scope };

export const validateScopeSearch = (search: Record<string, unknown>): { account?: string } =>
  typeof search.account === "string" ? { account: search.account } : {};

export const scopedLink = (to: string, scope: AccountScope) =>
  to === REGISTER_ALL ? { to: `/accounts/${scope}` } : { to, search: scopeSearch(scope) };

export const scopeInput = (scope: AccountScope) =>
  scope !== "uncategorized" && isView(scope) ? VIEWS[scope].filter : { account: scope };

const GROUP_PHRASES: Readonly<Record<string, string>> = {
  all: "every account",
  budgeted: "budget accounts",
  offbudget: "off-budget accounts",
};

export const scopePhrase = (scope: AccountScope, accountName: string | undefined) =>
  GROUP_PHRASES[scope] ?? accountName ?? "this account";

export const scopedAccount = (scope: AccountScope) => (isView(scope) ? undefined : scope);

export const useResetOnScope = (scope: string, reset: () => void) => {
  const [seen, setSeen] = useState(scope);

  if (seen === scope) {
    return;
  }

  setSeen(scope);
  reset();
};

export const useSetAccountScope = () => {
  const navigate = useNavigate();

  const onRegister = useRouterState({
    select: ({ location }) => location.pathname.startsWith("/accounts/"),
  });

  return (scope: AccountScope) => {
    inBackground(
      onRegister
        ? navigate({
            to: "/accounts/$account",
            params: { account: scope },
            search: (previous: Record<string, unknown>) => {
              const { accounts: _accounts, ...rest } = previous;

              return rest;
            },
          })
        : navigate({
            to: ".",
            search: (previous: Record<string, unknown>) => {
              const { account: _account, ...rest } = previous;

              return { ...rest, ...scopeSearch(scope) };
            },
          }),
    );
  };
};
