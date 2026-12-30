import type { Html } from "effect/ui/html";
import { Menu } from "@reeve/ui-next/menu";
import type { MenuOptions } from "@reeve/ui-next/menu";
import type { BudgetAsk } from "../ask.ts";
import type { AskGroup } from "../menus.ts";

export interface AskMenuOptions<M, R> extends Pick<MenuOptions<M, R>, "align" | "key" | "trigger"> {
  readonly groups: readonly AskGroup[];
  readonly onAsk: (ask: BudgetAsk) => M;
}

export const AskMenu = <M, R>(h: Html.H<M>, { groups, onAsk, ...options }: AskMenuOptions<M, R>) =>
  Menu(h, {
    ...options,
    groups: groups.map(({ items, ...group }, index) => ({
      ...group,
      separated: index > 0,
      items: items.map(({ ask, checked, label }) => ({
        value: label,
        label,
        disabled: ask === null,
        kind: checked === undefined ? "action" : "check",
        checked,
        keepsOpen: checked !== undefined,
      })),
    })),
    onPick: (label) => {
      const ask = groups.flatMap(({ items }) => items).find((item) => item.label === label)?.ask;

      return ask === null || ask === undefined ? undefined : onAsk(ask);
    },
  });
