import type { ItemCategory, Product, ProductDetail } from "@reeve/contract/catalog";
import { daysBetween, today } from "@reeve/contract/rules";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { BAR_ROW, BarTrack } from "@reeve/ui/charts/strips";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Plus } from "@reeve/ui/icons";
import { day, money } from "#books/format";
import { plural } from "#components/plural";
import { displayUnit, UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import { FRESH_DAYS, priceText } from "../prices.ts";
import type { StoreSlots } from "../prices.ts";
import { parentsOf, withKinds } from "../tree.ts";
import { Aliases } from "./Aliases.ts";
import { Kinds } from "./Kinds.ts";
import { perUnit, StoreDot } from "./price-text.ts";
import { ProductPageDefinition, ProductPageMessage } from "./product-page.ts";
import type { ProductPageState } from "./product-page.ts";

interface SideOptions {
  readonly product: ProductDetail;
  readonly everyone: readonly Product[];
  readonly categories: readonly ItemCategory[];
  readonly slots: StoreSlots;
  readonly model: ProductPageState;
}

const Section = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { aside, children, title }: { title: string; aside?: string; children: C },
) =>
  h.section
    .key(title)
    .class("grid gap-1 border-b px-3 py-3")
    .attr("aria-label", title)
    .children(
      h.header
        .class("flex items-baseline justify-between gap-3")
        .children(
          h.h2.class("text-sm font-medium").children(title),
          aside === undefined
            ? null
            : h.span.class("text-xs text-muted-foreground").children(aside),
        ),
      ...children,
    );

const Stores = ProductPageDefinition.fragment((h, { model, product, slots }: SideOptions) => {
  const { stores, unit } = product;
  const { book } = h.reads;
  const price = (amount: number) => priceText(amount, unit, (each) => money(book, each));
  const most = Math.max(1, ...stores.flatMap(({ average, latest }) => [latest, average]));
  return stores.length < 2
    ? null
    : Section(h, {
        title: "Stores",
        aside: `Latest and average, per ${displayUnit(unit).label}`,
        children: [
          h.ol.class("-mx-1.5 grid gap-px").children(
            stores.map(({ average, latest, latestDate, payee, payeeId, purchases }) => {
              const name = payee ?? "No store";
              const active = model.store !== null && model.store.payeeId === payeeId;
              const old = daysBetween(latestDate, today()) > FRESH_DAYS;
              return h.li.key(payeeId ?? "none").children(
                Pressable(
                  h,
                  "bare",
                  cn(
                    BAR_ROW,
                    "grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_3.25rem_3.25rem]",
                    active && "bg-accent",
                    old && "text-muted-foreground",
                  ),
                )
                  .attrs({
                    "aria-pressed": `${active}`,
                    "aria-label": `${name}, ${price(latest)}, average ${price(average)}`,
                    title: `Last bought on ${day(book, latestDate)}, ${plural(purchases, "purchase")}${old ? ". An old price: it may have moved." : ""}`,
                  })
                  .on("click", ProductPageMessage.ToggledStore({ store: { payeeId } }))
                  .children(
                    h.span
                      .class("flex min-w-0 items-center gap-2")
                      .children(
                        StoreDot(h, slots, payeeId),
                        h.span.class("truncate").children(name),
                      ),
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
    .class("flex items-baseline justify-between gap-4 py-0.5 text-sm")
    .children(
      h.dt.class("shrink-0 text-muted-foreground").children(label),
      h.dd.class("min-w-0 text-right wrap-anywhere").children(...children),
    );

const missingFrom = (fields: readonly (readonly [string, boolean])[]) => {
  const text = fields.flatMap(([label, filled]) => (filled ? [] : [label])).join(", ");
  return text === "" ? null : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
};

const Details = ProductPageDefinition.fragment(
  (h, { categories, everyone, product }: SideOptions) => {
    const { archived, effectiveItemCategoryId, itemCategoryId, notes, size, sizeUnit } = product;
    const category = categories.find(({ id }) => id === effectiveItemCategoryId)?.name;
    const parent = everyone.find(({ id }) => id === product.parentId);
    const sized = size !== null && sizeUnit !== null;
    const missing = missingFrom([
      ["item category", effectiveItemCategoryId !== null],
      ["size", sized],
      ["kind", product.parentId !== null],
      ["notes", notes !== null],
    ]);
    return Section(h, {
      title: "Details",
      children: [
        h.dl.class("grid").children(
          category === undefined
            ? null
            : Fact(h, "Item category", [
                category,
                itemCategoryId === null
                  ? h.span.class("ms-1 text-xs text-muted-foreground").children("from its parent")
                  : null,
              ]),
          Fact(h, "Prices per", [displayUnit(product.unit).label]),
          sized ? Fact(h, "One piece holds", [`${size} ${UNIT_LABELS[sizeUnit]}`]) : null,
          parent === undefined
            ? null
            : Fact(h, "A kind of", [
                h.a
                  .class("hover:underline")
                  .attr("href", AppRoute.Product.href({ params: { product: parent.id } }))
                  .children(parent.name),
              ]),
          notes === null ? null : Fact(h, "Notes", [notes]),
          archived ? Fact(h, "Status", ["Archived"]) : null,
        ),
        missing === null
          ? null
          : Button(h, { variant: "ghost", class: "-mx-2 justify-self-start text-muted-foreground" })
              .on("click", ProductPageMessage.ClickedEdit({ product }))
              .children(Icon(h, Plus), missing),
      ],
    });
  },
);

const KindsSection = ProductPageDefinition.fragment((h, { everyone, product }: SideOptions) => {
  const under = withKinds(everyone, product.id);
  const above = parentsOf(everyone, product.id);
  return Section(h, {
    title: "Kinds",
    aside: "Purchases and spent",
    children: [
      Kinds(h, {
        props: {
          product: product.id,
          kinds: product.kinds,
          candidates: everyone.flatMap(({ archived, id, name }) =>
            archived || under.has(id) || above.has(id) ? [] : [{ value: id, label: name }],
          ),
        },
      }),
    ],
  });
});

const Names = ProductPageDefinition.fragment((h, { product }: SideOptions) =>
  Section(h, {
    title: "Names on receipts",
    children: [
      h.div.class("-mx-1.5").children(
        Aliases(h, {
          props: {
            product: product.id,
            aliases: product.aliases,
            stores: product.stores.flatMap(({ payee, payeeId }) =>
              payeeId === null ? [] : [{ value: payeeId, label: payee ?? "" }],
            ),
          },
        }),
      ),
    ],
  }),
);

export const ProductSide = ProductPageDefinition.fragment((h, options: SideOptions) =>
  h.div
    .class("contents")
    .children(
      Stores(h, options),
      Details(h, options),
      options.product.kinds.length === 0 ? null : KindsSection(h, options),
      Names(h, options),
    ),
);
