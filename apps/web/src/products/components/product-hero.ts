import type { PricePoint, Product, ProductSummary } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import { daysBetween, today } from "@reeve/contract/rules";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui/charts/parts";
import type { LineSeries } from "@reeve/ui/charts/series";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";
import { day, money } from "#books/format";
import { displayUnit } from "#receipts/measures";
import { adviceHeadline, adviceNotes, rhythmText } from "../buying.ts";
import { latestAt, percentFrom, priceMove, priceSeries, priceText } from "../prices.ts";
import type { BuyAdvice, StoreLike } from "../prices.ts";
import { PriceChange } from "./price-text.ts";
import { ProductPageDefinition } from "./product-page.ts";

const UNCHANGED_UNDER = 0.05;

const Compared = <M>(h: Html.H<M>, label: string, before: number | null, now: number) => {
  if (before === null || before === 0) {
    return null;
  }
  const percent = percentFrom(before, now);
  return h.div
    .key(label)
    .class("flex items-baseline justify-between gap-2 text-xs")
    .children(
      h.dt.class("text-muted-foreground").children(label),
      h.dd.children(
        Math.abs(percent) < UNCHANGED_UNDER
          ? h.span.class("text-muted-foreground").children("No change")
          : PriceChange(h, percent),
      ),
    );
};

interface NextTimeOptions {
  readonly advice: BuyAdvice<StoreLike>;
  readonly unit: Unit;
  readonly summary: ProductSummary | undefined;
  readonly kind: string | undefined;
}

const NextTime = ProductPageDefinition.fragment(
  (h, { advice, kind, summary, unit }: NextTimeOptions) => {
    const { book } = h.reads;
    const price = (amount: number) => priceText(amount, unit, (each) => money(book, each));
    const rhythm = summary === undefined ? null : rhythmText(summary, today());
    const notes = [
      ...adviceNotes(advice, { price, day: (date) => day(book, date) }, kind),
      ...(rhythm === null ? [] : [rhythm]),
    ];

    return h.div
      .class("grid gap-1 border-t pt-3")
      .children(
        h.p.class("text-xs text-muted-foreground").children("Next time"),
        h.p
          .class("text-sm font-medium")
          .children(
            `${adviceHeadline(advice)}, `,
            h.span.class("tabular-nums").children(price(advice.store.latest)),
          ),
        h.ul
          .class("grid gap-0.5 text-xs text-muted-foreground")
          .children(notes.map((note) => h.li.key(note).children(note))),
      );
  },
);

interface PriceChartOptions {
  readonly points: readonly PricePoint[];
  readonly unit: Unit;
  readonly advice: BuyAdvice<StoreLike> | null;
}

const FIRST_DAY = "2000-01-01";

const PriceChart = ProductPageDefinition.fragment(
  (h, { advice, points, unit }: PriceChartOptions) => {
    const { book } = h.reads;
    const shown = displayUnit(unit);
    const { dates, stores } = priceSeries(points, unit);
    const lone = stores.length === 1;
    const best = advice === null ? null : (advice.store.payeeId ?? "none");
    const series = stores.map(({ key, name, prices }, index): LineSeries => {
      const strong = lone || key === best;
      return {
        kind: "line",
        key,
        label: name,
        color: seriesColor(lone ? 0 : index),
        values: prices,
        curve: "linear",
        bridged: true,
        width: strong ? 2.25 : 1.25,
        dots: strong ? 2.5 : 1.75,
        opacity: strong ? 1 : 0.55,
      };
    });

    return h.div.class("grid min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2 p-3").children(
      h.div.class("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1.5").children(
        h.h2.class("text-sm font-medium").children(`Price per ${shown.label}, by store`),
        h.ul
          .class("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs")
          .attr("aria-label", "Stores")
          .children(
            (lone ? [] : stores).map(({ key, name }, index) =>
              h.li
                .key(key)
                .class(
                  cn(
                    "flex items-center gap-1.5",
                    key === best ? "font-medium" : "text-muted-foreground",
                  ),
                )
                .children(
                  h.span
                    .class("h-0.5 w-3.5 rounded-full")
                    .attr("aria-hidden", "true")
                    .style({ backgroundColor: seriesColor(index) }),
                  name,
                ),
            ),
            advice === null
              ? null
              : h.li
                  .class("flex items-center gap-1.5 text-muted-foreground")
                  .children(
                    h.span
                      .class("w-3.5 border-t-2 border-dashed border-muted-foreground/60")
                      .attr("aria-hidden", "true"),
                    "Price to beat",
                  ),
          ),
      ),
      h.div.class("relative h-60 min-w-0 @max-xl:h-48").children(
        dates.length === 0
          ? h.p
              .class(
                "flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground",
              )
              .children(`No purchase in this range can be measured per ${shown.label}.`)
          : CartesianChart(h, {
              key: "prices",
              label: `Price per ${shown.label}, by store`,
              class: "h-full",
              series,
              slots: {
                labels: dates.map((date) => day(book, date)),
                places: dates.map((date) => daysBetween(FIRST_DAY, date)),
              },
              values: { from: "data", format: (value) => money(book, value) },
              margin: { top: 8, right: 8 },
              marks:
                advice === null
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
            }),
      ),
    );
  },
);

interface HeroOptions {
  readonly product: Product;
  readonly points: readonly PricePoint[];
  readonly ranged: readonly PricePoint[];
  readonly unit: Unit;
  readonly advice: BuyAdvice<StoreLike> | null;
  readonly summary: ProductSummary | undefined;
  readonly names: ReadonlyMap<string, string>;
}

export const ProductHero = ProductPageDefinition.fragment((h, options: HeroOptions) => {
  const { book } = h.reads;
  const { advice, names, points, product, ranged, summary, unit } = options;
  const move = priceMove(points);
  const shown = displayUnit(unit);
  const kindOf = (id: string | undefined) =>
    id === undefined || id === product.id ? undefined : names.get(id);
  const latestKind = kindOf(move?.latest.productId);
  return h.section
    .class(
      surfaceClass(
        "card",
        "grid divide-border overflow-hidden @3xl:grid-cols-[17rem_minmax(0,1fr)] @3xl:divide-x max-@3xl:divide-y",
      ),
    )
    .attr("aria-label", "Price")
    .children(
      h.div.class("grid content-start gap-3 p-4").children(
        move === null
          ? h.div
              .class("grid gap-1")
              .children(
                h.p.class("text-xs text-muted-foreground").children("Latest price"),
                h.p
                  .class("text-sm")
                  .children(
                    points.length === 0
                      ? "No purchases yet. Assign this product to a receipt line to start its price history."
                      : `No purchase can be measured per ${shown.label} yet: give the product a size, or its lines a unit.`,
                  ),
              )
          : h.div
              .class("grid gap-0.5")
              .children(
                h.p.class("text-xs text-muted-foreground").children("Latest price"),
                h.p
                  .class("text-3xl leading-9 font-medium tabular-nums")
                  .children(
                    money(book, Math.round(move.latest.pricePerBase * shown.factor)),
                    h.span
                      .class("ms-1.5 text-sm font-normal text-muted-foreground")
                      .children(`/ ${shown.label}`),
                  ),
                h.p
                  .class("truncate text-xs text-muted-foreground")
                  .children(
                    `${move.latest.payee ?? "No store"} · ${day(book, move.latest.date)}${latestKind === undefined ? "" : ` · ${latestKind}`}`,
                  ),
              ),
        move === null || move.previous === null
          ? null
          : h.dl
              .class("grid gap-1")
              .children(
                Compared(h, "Against the purchase before", move.previous, move.latest.pricePerBase),
                Compared(h, "Against the average before", move.average, move.latest.pricePerBase),
              ),
        advice === null
          ? null
          : NextTime(h, {
              advice,
              unit,
              summary,
              kind: kindOf(latestAt(points, advice.store.payeeId)?.productId),
            }),
      ),
      move === null ? null : PriceChart(h, { points: ranged, unit, advice }),
    );
});
