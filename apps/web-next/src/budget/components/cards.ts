import type { CategoryGroup } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import type { IconData } from "@reeve/ui-next/icon";
import { Ellipsis } from "@reeve/ui-next/icons";
import { Popover } from "@reeve/ui-next/popover";
import type { PopoverParts } from "@reeve/ui-next/popover";
import { RuleCount } from "#categories/components/RuleCount";
import type { BudgetAsk } from "../ask.ts";
import { categoryActions } from "../card-actions.ts";
import type { CategoryCardFacts } from "../card-actions.ts";

const TRIGGER =
  "-ms-1 flex h-6 w-0 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md text-muted-foreground opacity-0 outline-none transition-[width,margin,opacity] duration-150 group-hover/row:ms-0 group-hover/row:w-6 group-hover/row:opacity-100 hover:bg-accent focus-visible:ms-0 focus-visible:w-6 focus-visible:opacity-100 data-popup-open:ms-0 data-popup-open:w-6 data-popup-open:opacity-100";

const dotsTrigger = <M>(h: Html.H<M>) =>
  h.button
    .class(TRIGGER)
    .attr("type", "button")
    .children(Icon(h, Ellipsis, "size-3.5"));

export type CardTrigger<M> = ReturnType<Html.H<M>["button"]["class"]>;

export interface CardItem<M> {
  readonly label: string;
  readonly icon?: IconData | undefined;
  readonly danger?: boolean | undefined;
  readonly onClick: M;
}

export interface CardOptions<M> {
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly rulesOf: string | CategoryGroup;
  readonly items: readonly CardItem<M>[];
  readonly trigger?: CardTrigger<M> | undefined;
}

const cardItem = <M>(h: Html.H<M>, popover: PopoverParts, item: CardItem<M>) =>
  popover
    .close(
      Button(h, {
        variant: "ghost",
        class: cn(
          "justify-start font-normal",
          item.danger === true && "text-destructive-foreground",
        ),
      })
        .key(item.label)
        .on("click", item.onClick),
    )
    .children(item.icon === undefined ? null : Icon(h, item.icon), item.label);

export const Card = <M>(h: Html.H<M>, options: CardOptions<M>) =>
  Popover(h, {
    key: options.key,
    align: "start",
    class: "w-64",
    trigger: (trigger) =>
      trigger({
        element: (options.trigger ?? dotsTrigger(h)).attr("aria-label", `${options.name} options`),
      }),
    children: (popover) => [
      h.div
        .class("relative size-full max-h-(--available-height) overflow-clip p-4")
        .children(
          popover
            .title(h.h2.class("text-sm font-medium leading-snug break-words"))
            .children(options.name),
          options.description === null || options.description === ""
            ? null
            : popover
                .description(
                  h.p.class("mt-1.5 text-[13px] whitespace-pre-line text-muted-foreground"),
                )
                .children(options.description),
          RuleCount(h, { props: { of: options.rulesOf } }),
          h.div
            .class("-mx-2 -mb-2 mt-3 grid gap-0.5 border-t pt-2")
            .children(options.items.map((item) => cardItem(h, popover, item))),
        ),
    ],
  });

export interface CategoryCardOptions<M> extends CategoryCardFacts {
  readonly key: string;
  readonly onAsk: (ask: BudgetAsk) => M;
  readonly trigger?: CardTrigger<M>;
}

export const CategoryCard = <M>(
  h: Html.H<M>,
  { key, onAsk, trigger, ...facts }: CategoryCardOptions<M>,
) =>
  Card(h, {
    key,
    name: facts.category.name,
    description: facts.category.description,
    rulesOf: facts.category.id,
    trigger,
    items: categoryActions(facts).map(({ ask, ...item }) => ({ ...item, onClick: onAsk(ask) })),
  });
