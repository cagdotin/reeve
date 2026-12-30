import type { ItemCategory, Product, ProductAlias, ProductSummary } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import { daysBetween, today } from "@reeve/contract/rules";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { BAR_ROW, BarTrack } from "@reeve/ui-next/charts/strips";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Pencil } from "@reeve/ui-next/icons";
import { SegmentedToggle } from "@reeve/ui-next/segmented-toggle";
import { day, money } from "#books/format";
import { InsightCard, InsightEmpty, InsightGrid } from "#components/insight-card";
import { plural } from "#components/plural";
import { StatStrip, StatTile } from "#components/stat-strip";
import { displayUnit, UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import { FRESH_DAYS, priceText, quantityText } from "../prices.ts";
import type { StoreLike } from "../prices.ts";
import { parentsOf, withKinds } from "../tree.ts";
import { Aliases } from "./Aliases.ts";
import { Kinds } from "./Kinds.ts";
import { perUnit } from "./price-text.ts";
import { ProductPageDefinition, ProductPageMessage } from "./product-page.ts";
import type { ProductPageState } from "./product-page.ts";

const NEVER = {
  firstBought: null,
  lastBought: null,
  intervalDays: null,
  unmeasured: 0,
  spent: 0,
  purchases: 0,
  quantity: 0,
};

export const ProductStats = ProductPageDefinition.fragment(
  (h, summary: ProductSummary | undefined, unit: Unit) => {
    const { book } = h.reads;

    const {
      firstBought: first,
      intervalDays: interval,
      lastBought: last,
      unmeasured,
      ...all
    } = summary ?? NEVER;

    return StatStrip(h, "@2xl:grid-cols-4").children(
      StatTile(
        h,
        { label: "Spent", value: money(book, all.spent), note: "All time" },
        "All time, kinds included. Each line's share of what its receipt paid, tax and discounts spread as the Item spending report does, so it can differ from the sum of the lines below.",
      ),
      StatTile(
        h,
        {
          label: "Purchases",
          value: String(all.purchases),
          note: first === null ? "None yet" : `Since ${first.slice(0, 4)}`,
        },
        first === null ? undefined : `Receipt lines since ${day(book, first)}, kinds included.`,
      ),
      StatTile(
        h,
        {
          label: "Bought",
          value: quantityText(all.quantity, unit),
          note: unmeasured > 0 ? `${unmeasured} not measured` : "All time",
        },
        unmeasured > 0
          ? `${unmeasured} lines cannot be measured in this unit and are left out.`
          : undefined,
      ),
      StatTile(
        h,
        {
          label: "Bought every",
          value: interval === null ? "–" : `${Math.round(interval)} days`,
          note: last === null ? "Never bought" : `Last ${day(book, last)}`,
        },
        "The average days between the days it was bought. It takes three such days to say.",
      ),
    );
  },
);

export interface CardsOptions {
  readonly product: Product & {
    readonly aliases: readonly ProductAlias[];
    readonly children: readonly Product[];
  };
  readonly everyone: readonly Product[];
  readonly categories: readonly ItemCategory[];
  readonly stores: readonly StoreLike[];
  readonly best: StoreLike | null;
  readonly summary: ProductSummary | undefined;
  readonly unit: Unit;
  readonly model: ProductPageState;
}

const Stores = ProductPageDefinition.fragment((h, { best, model, stores, unit }: CardsOptions) => {
  const { book } = h.reads;
  const price = (amount: number) => priceText(amount, unit, (each) => money(book, each));
  const most = Math.max(1, ...stores.flatMap(({ average, latest }) => [latest, average]));

  return InsightCard(h, {
    title: "Cheapest stores",
    aside: `latest and average, per ${displayUnit(unit).label}`,
    children: [
      stores.length === 0
        ? InsightEmpty(h, "No purchase has a unit price yet.")
        : h.ol.class("grid gap-px").children(
            stores.map((store) => {
              const { average, latest, latestDate, payeeId, purchases } = store;
              const name = store.payee ?? "No store";
              const active = model.store !== null && model.store.payeeId === payeeId;
              const old = daysBetween(latestDate, today()) > FRESH_DAYS;

              return h.li.key(payeeId ?? "none").children(
                h.button
                  .class(
                    cn(
                      BAR_ROW,
                      "grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_3.25rem_3.25rem]",
                      active && "bg-accent",
                      old && "text-muted-foreground",
                    ),
                  )
                  .attrs({
                    type: "button",
                    "aria-pressed": `${active}`,
                    "aria-label": `${name}, ${price(latest)}, average ${price(average)}`,
                    title: `Last bought on ${day(book, latestDate)}, ${plural(purchases, "purchase")}${old ? ". An old price: it may have moved." : ""}`,
                  })
                  .on("click", ProductPageMessage.ToggledStore({ store: { payeeId } }))
                  .children(
                    h.span
                      .class(cn("truncate", best?.payeeId === payeeId && "font-medium"))
                      .children(name),
                    BarTrack(h, { value: latest, most, tick: average, faded: old }),
                    h.span
                      .class("text-right font-medium tabular-nums")
                      .children(perUnit(book, latest, unit)),
                    h.span
                      .class("text-right text-muted-foreground tabular-nums")
                      .children(perUnit(book, average, unit)),
                  ),
              );
            }),
          ),
    ],
  });
});

const Fact = <M, C extends View.Children<M>>(h: Html.H<M>, label: string, children: C) =>
  h.div
    .key(label)
    .class("grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-2 px-1.5 py-1 text-[13px]")
    .children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd.class("min-w-0 truncate").children(...children),
    );

const None = <M>(h: Html.H<M>) => h.span.class("text-muted-foreground").children("None");

const Details = ProductPageDefinition.fragment(
  (h, { categories, everyone, product }: CardsOptions) => {
    const { archived, effectiveItemCategoryId, itemCategoryId, notes, size, sizeUnit } = product;
    const category = categories.find(({ id }) => id === effectiveItemCategoryId)?.name;
    const parent = everyone.find(({ id }) => id === product.parentId);

    return InsightCard(h, {
      title: "Details",
      aside: Button(h, { variant: "ghost" })
        .on("click", ProductPageMessage.OpenedDialog({ dialog: "editing" }))
        .children(Icon(h, Pencil), "Edit…"),
      children: [
        h.dl.class("grid").children(
          Fact(h, "Item category", [
            category ?? None(h),
            itemCategoryId === null && category !== undefined
              ? h.span.class("ms-1 text-xs text-muted-foreground").children("from its parent")
              : null,
          ]),
          Fact(h, "A kind of", [
            parent === undefined
              ? None(h)
              : h.a
                  .class("hover:underline")
                  .attr("href", AppRoute.Product.href({ params: { product: parent.id } }))
                  .children(parent.name),
          ]),
          Fact(h, "Prices per", [displayUnit(product.unit).label]),
          Fact(h, "One piece holds", [
            size === null || sizeUnit === null ? None(h) : `${size} ${UNIT_LABELS[sizeUnit]}`,
          ]),
          Fact(h, "Notes", [h.span.attr("title", notes ?? undefined).children(notes ?? None(h))]),
          archived ? Fact(h, "Status", ["Archived"]) : null,
        ),
      ],
    });
  },
);

const NAMES = [
  { value: "aliases", label: "Aliases" },
  { value: "kinds", label: "Kinds" },
];

const Names = ProductPageDefinition.fragment(
  (h, { everyone, model, product, stores, summary }: CardsOptions) => {
    const tab = model.names ?? (product.children.length > 0 ? "kinds" : "aliases");
    const under = withKinds(everyone, product.id);
    const above = parentsOf(everyone, product.id);

    return InsightCard(h, {
      title: "Names",
      aside: SegmentedToggle(h, {
        key: "names",
        label: "Show",
        items: NAMES,
        value: tab,
        onPick: (value) =>
          ProductPageMessage.PickedNames({ names: value === "kinds" ? "kinds" : "aliases" }),
      }),
      children: [
        tab === "aliases"
          ? Aliases(h, {
              props: {
                product: product.id,
                aliases: product.aliases,
                stores: stores.flatMap(({ payee, payeeId }) =>
                  payeeId === null ? [] : [{ value: payeeId, label: payee ?? "" }],
                ),
              },
            })
          : Kinds(h, {
              props: {
                product: product.id,
                kinds: summary?.kinds ?? [],
                candidates: everyone.flatMap(({ archived, id, name }) =>
                  archived || under.has(id) || above.has(id) ? [] : [{ value: id, label: name }],
                ),
              },
            }),
      ],
    });
  },
);

export const ProductCards = ProductPageDefinition.fragment((h, options: CardsOptions) =>
  InsightGrid(h, 3).children(Stores(h, options), Details(h, options), Names(h, options)),
);
