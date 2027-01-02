import type { PricePoint, ProductDetail } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import { daysBetween, today } from "@reeve/contract/rules";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui/charts/parts";
import type { LineSeries } from "@reeve/ui/charts/series";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { day, money } from "#books/format";
import { RangeChoice } from "#components/RangeChoice";
import { displayUnit } from "#receipts/measures";
import { adviceHeadline, adviceNotes, moveText, rhythmText } from "../buying.ts";
import { latestAt, priceMove, priceSeries, priceText, quantityText, storeKey } from "../prices.ts";
import type { BuyAdvice, StoreLike, StoreSlots } from "../prices.ts";
import { ProductPageDefinition, ProductPageMessage } from "./product-page.ts";

const SECTION = "border-b px-3 py-3";

interface PriceOptions {
  readonly product: ProductDetail;
  readonly advice: BuyAdvice<StoreLike> | null;
}

export const ProductPrice = ProductPageDefinition.fragment(
  (h, { advice, product }: PriceOptions) => {
    const { book } = h.reads;
    const { history: points, unit } = product;
    const move = priceMove(points);
    const shown = displayUnit(unit);
    if (move === null) {
      return h.section
        .class(SECTION, "text-sm text-muted-foreground")
        .attr("aria-label", "Price")
        .children(
          points.length === 0
            ? "No purchases yet. Assign this product to a receipt line to start its price history."
            : `No purchase can be measured per ${shown.label} yet: give the product a size, or its lines a unit.`,
        );
    }
    const { before, latest } = move;
    const words = {
      price: (amount: number) => priceText(amount, unit, (each) => money(book, each)),
      day: (date: string) => day(book, date),
    };
    const kindOf = (point: PricePoint | undefined) =>
      point === undefined || point.productId === product.id ? undefined : point.product;
    const latestKind = kindOf(latest);
    const store = latest.payee ?? "No store";
    const compared = advice === null || advice.only ? null : advice;
    const notes = [
      ...(compared === null
        ? []
        : adviceNotes(compared, words, kindOf(latestAt(points, compared.store.payeeId)))),
      ...(before === null
        ? []
        : [
            `${compared === null ? "Price there" : `${store} itself`}: ${moveText(before, latest, words.day)}.`,
          ]),
    ];

    return h.section
      .class(SECTION, "flex flex-wrap items-end gap-x-10 gap-y-2")
      .attr("aria-label", "Price")
      .children(
        h.div.class("min-w-40").children(
          h.p
            .class("text-3xl leading-9 font-medium tabular-nums")
            .attr("aria-label", `Latest price ${words.price(latest.pricePerBase)}`)
            .children(
              money(book, Math.round(latest.pricePerBase * shown.factor)),
              h.span
                .class("ms-1.5 text-sm font-normal text-muted-foreground")
                .children(`/ ${shown.label}`),
            ),
          h.p
            .class("text-sm text-muted-foreground")
            .children(
              [
                store,
                words.day(latest.date),
                ...(latestKind === undefined ? [] : [latestKind]),
              ].join(" · "),
            ),
        ),
        compared === null && notes.length === 0
          ? null
          : h.div
              .class("grid min-w-0 gap-0.5 text-sm")
              .children(
                compared === null
                  ? null
                  : h.p.class("font-medium tabular-nums").children(adviceHeadline(compared, words)),
                notes.length === 0
                  ? null
                  : h.p.class("text-muted-foreground tabular-nums").children(notes.join(" ")),
              ),
      );
  },
);

const Fact = <M>(h: Html.H<M>, label: string, value: string, title?: string) =>
  h.div
    .key(label)
    .class("flex gap-1.5")
    .attr("title", title)
    .children(
      h.dt.class("text-muted-foreground").children(label),
      h.dd.class("tabular-nums").children(value),
    );

export const ProductFacts = ProductPageDefinition.fragment(
  (h, { summary, unit }: ProductDetail) => {
    const { book } = h.reads;
    const { firstBought, lastBought, purchases, quantity, spent, unmeasured } = summary;
    const when = firstBought === lastBought ? "on" : "since";
    const rhythm = rhythmText(summary, today());
    return firstBought === null
      ? null
      : h.dl
          .class("flex flex-wrap gap-x-6 gap-y-1 border-b px-3 py-2 text-sm")
          .attr("aria-label", "Summary")
          .children(
            Fact(
              h,
              "Spent",
              money(book, spent),
              "All time, kinds included. Each line's share of what its receipt paid, tax and discounts spread, so it can differ from the sum of the lines below.",
            ),
            Fact(
              h,
              "Bought",
              purchases === 1 ? "once" : `${purchases} times ${when} ${day(book, firstBought)}`,
              `${quantityText(quantity, unit)} in all${unmeasured > 0 ? `, without ${unmeasured} lines that cannot be measured in this unit` : ""}`,
            ),
            rhythm === null
              ? null
              : Fact(h, "About every", rhythm, "The average days between the days it was bought."),
          );
  },
);

interface PriceChartOptions {
  readonly ranged: readonly PricePoint[];
  readonly months: number | null;
  readonly unit: Unit;
  readonly advice: BuyAdvice<StoreLike> | null;
  readonly slots: StoreSlots;
}

const FIRST_DAY = "2000-01-01";

const ENOUGH_DAYS = 2;

const PriceLines = ProductPageDefinition.fragment(
  (h, { advice, ranged, slots, unit }: PriceChartOptions) => {
    const { book } = h.reads;
    const shown = displayUnit(unit);
    const { dates, stores } = priceSeries(ranged, unit, slots);
    if (dates.length < ENOUGH_DAYS) {
      return h.p
        .class(
          "flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground",
        )
        .children(
          dates.length === 0
            ? "No purchase with a unit price in this range."
            : "Bought on one day in this range.",
        );
    }
    const lone = slots.size === 1;
    const best = advice === null ? null : slots.get(storeKey(advice.store.payeeId));
    const series = stores.map(({ name, prices, slot }): LineSeries => {
      const strong = lone || slot === best;
      return {
        kind: "line",
        key: String(slot),
        label: name,
        color: seriesColor(slot),
        values: prices,
        curve: "linear",
        bridged: true,
        width: strong ? 2.25 : 1.5,
        dots: strong ? 3 : 2.5,
        opacity: strong ? 1 : 0.75,
      };
    });
    return CartesianChart(h, {
      key: "prices",
      label: `Price per ${shown.label}, by store`,
      class: "h-full",
      series,
      slots: {
        labels: dates.map((date) => day(book, date)),
        places: dates.map((date) => daysBetween(FIRST_DAY, date)),
      },
      values: { from: "data", format: (value) => money(book, value) },
      margin: { top: 12, right: 12 },
      marks:
        advice === null || lone
          ? []
          : [
              {
                at: "value",
                value: Math.round(advice.store.latest * shown.factor),
                color: CHROME.ink,
                dash: "4 4",
                opacity: 0.45,
                stretches: true,
              },
            ],
      tooltip: (index) =>
        TooltipCard(h, {
          title: `${day(book, dates[index] ?? "")} · per ${shown.label}`,
          rows: seriesRows(series, index, (value) => money(book, value)),
        }),
    });
  },
);

export const PriceChart = ProductPageDefinition.fragment((h, options: PriceChartOptions) => {
  const { advice, months, slots, unit } = options;
  return h.section
    .class("grid gap-2 border-b px-3 py-2")
    .attr("aria-label", "Price over time")
    .children(
      h.div.class("flex min-h-7 items-center justify-between gap-4").children(
        h.h2.class("text-sm font-medium").children(`Price per ${displayUnit(unit).label}`),
        advice === null || slots.size === 1
          ? null
          : h.span
              .class("ms-auto flex items-center gap-1.5 text-xs text-muted-foreground")
              .children(
                h.span
                  .class("w-3.5 border-t-2 border-dashed border-muted-foreground/60")
                  .attr("aria-hidden", "true"),
                "Price to beat",
              ),
        RangeChoice(h, {
          props: { months },
          onEmit: { Picked: (range) => ProductPageMessage.PickedRange({ months: range.months }) },
        }),
      ),
      h.div.class("relative h-64 min-w-0 @max-xl:h-48").children(PriceLines(h, options)),
    );
});

export const BoughtOnce = ProductPageDefinition.fragment((h, lines: number) =>
  h.p
    .class(SECTION, "text-sm text-muted-foreground")
    .children(
      `Bought ${lines === 1 ? "once" : "on one day"}. The price chart starts with the next purchase.`,
    ),
);
