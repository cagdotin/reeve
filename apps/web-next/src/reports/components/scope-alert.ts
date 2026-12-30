import type { AccountScope } from "@reeve/contract/catalog";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { PageAlert } from "#shell/components/PageAlert";
import { exploredScopeTitle } from "../scope.ts";

export interface ScopeAlertOptions<M> {
  readonly explored: AccountScope;
  readonly accounts: AsyncResult.AsyncResult<
    readonly { readonly id: string; readonly name: string }[],
    unknown
  >;
  readonly onReset: M;
}

export const ScopeAlert = <M>(
  h: Html.H<M>,
  { accounts, explored, onReset }: ScopeAlertOptions<M>,
) =>
  PageAlert(h, {
    key: "explored-scope",
    variant: "info",
    title: exploredScopeTitle(
      explored,
      AsyncResult.getOrElse(accounts, () => []),
    ),
    action: Button(h, { variant: "ghost" }).on("click", onReset).children("Use saved accounts"),
  });
