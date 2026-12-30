import type { ProductMover, ProductOverview } from "@reeve/contract/catalog";
import { BAR_ROW, BarTrack, RankedBars } from "@reeve/ui-next/charts/strips";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { cn } from "@reeve/ui-next/cn";
import { SegmentedToggle } from "@reeve/ui-next/segmented-toggle";
import { day, money } from "#books/format";
import { AttentionAlerts } from "#components/attention";
import { sameFilters } from "#components/facet-values";
import { InsightCard, InsightEmpty, InsightPanel } from "#components/insight-card";
import { StatAllClear, StatButton, StatStrip, StatTile } from "#components/stat-strip";
import { displayUnit } from "#receipts/measures";
import { priceText } from "../prices.ts";
import { attentionItems, CATEGORY_FILTER, topCategories, topProducts } from "../products.ts";
import type { ProductCheck, ProductView } from "../products.ts";
import { perUnit, PriceChange } from "./price-text.ts";
import { ProductsPageDefinition, ProductsPageMessage } from "./products-page.ts";
import type { ProductsModel } from "./products-page.ts";

interface Insights {
  readonly model: ProductsModel;
  readonly overview: ProductOverview;
}

const toggledView = (current: ProductView, view: Exclude<ProductView, null>) =>
  ProductsPageMessage.SelectedView({ view: current === view ? null : view });

const Summary = ProductsPageDefinition.fragment(
  (h, { attention, movers, summary }: ProductOverview, checksPassed: number | null) => {
    const view = h.props.route.search.tab ?? null;
    const format = (amount: number) => money(h.reads.book, amount);
    const { archivedProducts, archivedSpent, previous, products, spent, unassignedSpent } = summary;
    const { cheaperCount, dearerCount } = movers;
    const moved = dearerCount + cheaperCount;

    return StatStrip(h, checksPassed === null ? "@2xl:grid-cols-4" : "@2xl:grid-cols-5").children(
      StatTile(
        h,
        {
          label: "Products",
          value: String(products),
          change: previous === null ? null : products - previous.products,
        },
        `Products bought in the range${archivedProducts > 0 ? `, ${archivedProducts} of them archived` : ""}. A product counts once however many lines it has; a parent with only kinds bought is not counted.`,
      ),
      StatTile(
        h,
        {
          label: "Spent",
          value: format(spent),
          change: previous === null ? null : spent - previous.spent,
          format,
        },
        [
          "Every receipt line, with each receipt's tax and discounts spread over its lines.",
          `${format(spent - unassignedSpent)} on products${archivedSpent === 0 ? "" : `, ${format(archivedSpent)} of it on archived ones`}.`,
          `${format(unassignedSpent)} on lines without a product.`,
        ].join("\n"),
      ),
      StatButton(h, {
        label: `${moved} price movers`,
        title: "Products whose latest price moved 1% or more. Lists them in the table.",
        active: view === "changes",
        disabled: moved === 0,
        onPick: toggledView(view, "changes"),
        stat: {
          label: "Price movers",
          value: String(moved),
          note: `${dearerCount} dearer, ${cheaperCount} cheaper`,
        },
      }),
      StatButton(h, {
        label: `${attention.unassigned} unassigned lines`,
        title: `Across the book, whatever the range. ${format(unassignedSpent)} of them in this range.`,
        active: view === "unassigned",
        disabled: attention.unassigned === 0 && view !== "unassigned",
        onPick: toggledView(view, "unassigned"),
        stat: {
          label: "Unassigned",
          value: String(attention.unassigned),
          note: attention.named > 0 ? `${attention.named} exact match` : "No product",
        },
      }),
      checksPassed === null ? null : StatAllClear(h, checksPassed),
    );
  },
);

const Mover = ProductsPageDefinition.fragment(
  (h, mover: ProductMover, look: { most: number; color: string; active: boolean }) => {
    const { book } = h.reads;
    const { before, changePct, id, latest, name, payee, unit } = mover;
    const price = (amount: number) => priceText(amount, unit, (each) => money(book, each));

    return h.li.key(id).children(
      h.button
        .class(
          cn(
            BAR_ROW,
            "grid grid-cols-[minmax(0,1fr)_auto_2.5rem_3rem]",
            look.active && "bg-accent",
          ),
        )
        .attrs({
          type: "button",
          "aria-pressed": `${look.active}`,
          title: `${price(before)} before; ${price(latest)} at ${payee ?? "no store"} on ${day(book, mover.date)}`,
        })
        .on("click", ProductsPageMessage.ClickedProduct({ name }))
        .children(
          h.span.class("truncate").children(name),
          h.span
            .class("text-muted-foreground tabular-nums")
            .children(
              `${perUnit(book, before, unit)} → ${perUnit(book, latest, unit)}`,
              h.span.class("ms-1").children(`/ ${displayUnit(unit).label}`),
            ),
          BarTrack(h, { value: Math.abs(changePct), most: look.most, color: look.color }).attr(
            "aria-hidden",
            "true",
          ),
          PriceChange(h, changePct, "text-right font-medium"),
        ),
    );
  },
);

interface MoverList {
  readonly title: string;
  readonly movers: readonly ProductMover[];
  readonly count: number;
  readonly color: string;
  readonly most: number;
}

const Movers = ProductsPageDefinition.fragment((h, list: MoverList, query: string) =>
  h.div
    .key(list.title)
    .class("min-w-0")
    .children(
      h.h3
        .class("flex h-6 items-center justify-between px-1.5 text-xs text-muted-foreground")
        .children(list.title, h.span.class("tabular-nums").children(String(list.count))),
      list.movers.length === 0
        ? InsightEmpty(h, "Nothing.")
        : h.ul.class("grid gap-px").children(
            list.movers.map((mover) =>
              Mover(h, mover, {
                most: list.most,
                color: list.color,
                active: query === mover.name,
              }),
            ),
          ),
    ),
);

const COMPARE = [
  { value: "average", label: "Average before" },
  { value: "previous", label: "Last purchase" },
];

const PriceMovers = ProductsPageDefinition.fragment(
  (h, movers: ProductOverview["movers"], { compareTo, query }: ProductsModel) => {
    const { cheaper, cheaperCount, dearer, dearerCount } = movers;

    const most = Math.max(
      1,
      ...[...dearer, ...cheaper].map(({ changePct }) => Math.abs(changePct)),
    );

    return h.div.class("grid min-w-0 @2xl:col-span-2 @5xl:col-span-6").children(
      InsightCard(h, {
        title: "Price changes",
        aside: SegmentedToggle(h, {
          key: "compare",
          label: "Compare the latest price with",
          items: COMPARE,
          value: compareTo,
          onPick: (value) =>
            ProductsPageMessage.PickedCompare({
              compareTo: value === "previous" ? "previous" : "average",
            }),
        }),
        children: [
          dearerCount + cheaperCount === 0
            ? InsightEmpty(
                h,
                compareTo === "average"
                  ? "No latest price moved 1% from its average before this range."
                  : "No latest price moved 1% from the purchase before it.",
              )
            : h.div.class("@container").children(
                h.div.class("grid gap-x-5 gap-y-2 @2xl:grid-cols-2").children(
                  Movers(
                    h,
                    {
                      title: "Dearer",
                      movers: dearer,
                      count: dearerCount,
                      color: CHROME.out,
                      most,
                    },
                    query,
                  ),
                  Movers(
                    h,
                    {
                      title: "Cheaper",
                      movers: cheaper,
                      count: cheaperCount,
                      color: seriesColor(0),
                      most,
                    },
                    query,
                  ),
                ),
              ),
        ],
      }),
    );
  },
);

const TopProducts = ProductsPageDefinition.fragment((h, { model, overview }: Insights) => {
  const { book } = h.reads;
  const top = topProducts(overview.products);
  const ranged = model.months !== null;

  return InsightCard(h, {
    title: "Top products",
    aside: "by spending",
    children: [
      top.length === 0
        ? InsightEmpty(h, "Nothing bought in this range.")
        : RankedBars(
            h,
            top.map(({ id, kinds, name, rollup }) => ({
              key: id,
              label: name,
              value: rollup.spent,
              shown: money(book, rollup.spent),
              ...(ranged && { previous: rollup.previousSpent }),
              tooltip: [
                `${rollup.purchases} purchases`,
                ...(kinds > 0 ? ["kinds included"] : []),
                ...(ranged ? [`${money(book, rollup.previousSpent)} in the period before`] : []),
                ...(rollup.lastBought === null ? [] : [`last on ${day(book, rollup.lastBought)}`]),
              ].join(", "),
              active: model.query === name,
              onPick: ProductsPageMessage.ClickedProduct({ name }),
            })),
          ),
    ],
  });
});

const Categories = ProductsPageDefinition.fragment((h, { model, overview }: Insights) => {
  const { book } = h.reads;
  const ranked = topCategories(overview.categories);
  const ranged = model.months !== null;

  return InsightCard(h, {
    title: "Item categories",
    aside: "by spending",
    children: [
      ranked.length === 0
        ? InsightEmpty(h, "Nothing bought in this range.")
        : RankedBars(
            h,
            ranked.map(({ id, lines, name, previousSpent, spent }) => {
              const filters = CATEGORY_FILTER(id);
              const active = sameFilters(model.filters, filters);

              return {
                key: id ?? "none",
                label: name,
                value: spent,
                shown: money(book, spent),
                ...(ranged && { previous: previousSpent }),
                title: ranged
                  ? `${lines} lines, ${money(book, previousSpent)} in the period before`
                  : `${lines} lines`,
                active,
                onPick: ProductsPageMessage.PickedFilters({ filters: active ? {} : filters }),
              };
            }),
          ),
    ],
  });
});

export const isActiveCheck = (
  { filters, view: opens }: ProductCheck,
  shown: Pick<ProductsModel, "filters" | "namedOnly"> & { readonly view: ProductView },
) =>
  opens === undefined
    ? shown.view !== "unassigned" && sameFilters(shown.filters, filters ?? {})
    : shown.view === "unassigned" && shown.namedOnly === (opens === "named");

export const ProductInsights = ProductsPageDefinition.fragment((h, insights: Insights) => {
  const { model, overview } = insights;
  const checks = attentionItems(overview.attention);
  const clear = checks.every(({ count }) => count === 0);
  const shown = { ...model, view: h.props.route.search.tab ?? null };

  return InsightPanel(h).children(
    Summary(h, overview, clear ? checks.length : null),
    AttentionAlerts(h, {
      items: checks,
      isActive: (check) => isActiveCheck(check, shown),
      onChoose: ({ filters, view }) =>
        view === undefined
          ? ProductsPageMessage.PickedCheckFilters({ filters: filters ?? {} })
          : ProductsPageMessage.ClickedCheck({ named: view === "named" }),
    }),
    h.div
      .class("grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-6")
      .children(
        PriceMovers(h, overview.movers, model),
        h.div.class("grid min-w-0 @5xl:col-span-3").children(TopProducts(h, insights)),
        h.div.class("grid min-w-0 @5xl:col-span-3").children(Categories(h, insights)),
      ),
  );
});
