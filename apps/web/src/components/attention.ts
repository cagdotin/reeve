import type { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { PageAlert } from "#shell/components/PageAlert";

export interface AttentionCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly title?: string;
}

type Choosing<M, Item> =
  | { readonly onChoose: (item: Item) => M }
  | { readonly hrefOf: (item: Item) => string };

type AttentionOptions<M, Item> = Choosing<M, Item> & {
  readonly items: readonly Item[];
  readonly isActive: (item: Item) => boolean;
};

export const AttentionAlerts = <M, Item extends AttentionCheck>(
  h: Html.H<M>,
  options: AttentionOptions<M, Item>,
) =>
  options.items.flatMap((item) => {
    const name = `${item.count} ${item.open}`;
    const active = options.isActive(item);
    const words = active ? "Show all" : "Show";
    const named = { "aria-label": name, title: item.title };
    return item.count === 0
      ? []
      : [
          PageAlert(h, {
            key: `check-${item.id}`,
            variant: "warning",
            title: name,
            action:
              "hrefOf" in options
                ? ButtonLink(h, options.hrefOf(item), { variant: "ghost" })
                    .attrs({ ...named, "aria-current": active ? "true" : undefined })
                    .children(words)
                : Button(h, { variant: "ghost" })
                    .attrs({ ...named, "aria-pressed": active ? "true" : "false" })
                    .on("click", options.onChoose(item))
                    .children(words),
          }),
        ];
  });
