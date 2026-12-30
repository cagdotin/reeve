import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { PageAlert } from "#shell/components/PageAlert";

export interface AttentionCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly title?: string;
}

export interface AttentionOptions<M, Item> {
  readonly items: readonly Item[];
  readonly isActive: (item: Item) => boolean;
  readonly onChoose: (item: Item) => M;
}

export const AttentionAlerts = <M, Item extends AttentionCheck>(
  h: Html.H<M>,
  { isActive, items, onChoose }: AttentionOptions<M, Item>,
) =>
  items.flatMap((item) => {
    const name = `${item.count} ${item.open}`;
    const active = isActive(item);

    return item.count === 0
      ? []
      : [
          PageAlert(h, {
            key: `check-${item.id}`,
            variant: "warning",
            title: name,
            action: Button(h, { variant: "ghost" })
              .attrs({
                "aria-pressed": active ? "true" : "false",
                "aria-label": name,
                title: item.title,
              })
              .on("click", onChoose(item))
              .children(active ? "Show all" : "Show"),
          }),
        ];
  });
