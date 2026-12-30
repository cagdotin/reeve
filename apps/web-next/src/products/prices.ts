import type { PricePoint } from "@reeve/contract/catalog";
import { dimensionOf } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";
import { daysBetween } from "@reeve/contract/rules";
import { compareValues } from "#components/compare";
import type { Sort } from "#components/insights";
import { displayUnit, UNIT_LABELS } from "#receipts/measures";

export const FRESH_DAYS = 180;

const CHART_STORES = 7;

const OTHER_STORES = "other";

const NO_STORE = "none";

export const signedPercent = (percent: number) =>
  `${percent > 0 ? "+" : "−"}${Math.abs(percent).toFixed(Math.abs(percent) < 10 ? 1 : 0)}%`;

export const priceText = (
  price: number,
  unit: Unit,
  format: (amount: number) => string,
): string => {
  const shown = displayUnit(unit);

  return `${format(Math.round(price * shown.factor))} / ${shown.label}`;
};

export interface PriceMove {
  readonly latest: PricePoint & { readonly pricePerBase: number };
  readonly previous: number | null;
  readonly average: number | null;
}

const priced = (points: readonly PricePoint[]) =>
  points.filter(
    (point): point is PricePoint & { pricePerBase: number } => (point.pricePerBase ?? 0) > 0,
  );

export const priceMove = (points: readonly PricePoint[]): PriceMove | null => {
  const all = priced(points);
  const latest = all.at(-1);

  if (latest === undefined) {
    return null;
  }

  const earlier = all.slice(0, -1).filter((point) => point.productId === latest.productId);

  return {
    latest,
    previous: earlier.at(-1)?.pricePerBase ?? null,
    average:
      earlier.length === 0
        ? null
        : earlier.reduce((sum, point) => sum + point.pricePerBase, 0) / earlier.length,
  };
};

export const latestAt = (points: readonly PricePoint[], payeeId: string | null) =>
  priced(points).findLast((point) => point.payeeId === payeeId);

export const percentFrom = (before: number, now: number) => ((now - before) / before) * 100;

export interface StoreLike {
  readonly payeeId: string | null;
  readonly payee: string | null;
  readonly latest: number;
  readonly latestDate: string;
  readonly average: number;
  readonly purchases: number;
}

export interface BuyAdvice<Store extends StoreLike> {
  readonly store: Store;
  readonly stale: boolean;
  readonly next: Store | null;
  readonly older: Store | null;
  readonly only: boolean;
}

export const buyAdvice = <Store extends StoreLike>(
  stores: readonly Store[],
  today: string,
): BuyAdvice<Store> | null => {
  const [first] = stores;

  if (first === undefined) {
    return null;
  }

  const fresh = (store: Store) => daysBetween(store.latestDate, today) <= FRESH_DAYS;
  const recent = stores.filter(fresh);
  const store = recent[0] ?? first;
  const pool = recent.length > 0 ? recent : stores;

  return {
    store,
    stale: recent.length === 0,
    next: pool[1] ?? null,
    older: first !== store && first.latest < store.latest ? first : null,
    only: stores.length === 1,
  };
};

export interface StoreSeries {
  readonly key: string;
  readonly name: string;
  readonly prices: readonly (number | null)[];
}

export interface PriceSeries {
  readonly dates: readonly string[];
  readonly stores: readonly StoreSeries[];
}

export const priceSeries = (points: readonly PricePoint[], unit: Unit): PriceSeries => {
  const { factor } = displayUnit(unit);
  const all = priced(points);
  const uses = Map.groupBy(all, (point) => point.payeeId ?? NO_STORE);

  const ranked = [...uses]
    .map(([key, bought]) => ({ key, name: bought[0]?.payee ?? "No store", count: bought.length }))
    .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const drawn = ranked.slice(0, CHART_STORES).map(({ key, name }) => ({ key, name }));
  const named = new Set(drawn.map(({ key }) => key));
  const days = new Map<string, Map<string, number>>();

  for (const { date, payeeId, pricePerBase } of all) {
    const own = payeeId ?? NO_STORE;
    const prices = days.get(date) ?? new Map<string, number>();
    prices.set(named.has(own) ? own : OTHER_STORES, Math.round(pricePerBase * factor));
    days.set(date, prices);
  }

  const stores =
    ranked.length > CHART_STORES ? [...drawn, { key: OTHER_STORES, name: "Other stores" }] : drawn;

  return {
    dates: [...days.keys()],
    stores: stores.map(({ key, name }) => ({
      key,
      name,
      prices: [...days.values()].map((prices) => prices.get(key) ?? null),
    })),
  };
};

export const PURCHASE_SORTS = ["date", "store", "quantity", "paid", "per"] as const;

export type PurchaseSortKey = (typeof PURCHASE_SORTS)[number];

export type PurchaseSort = Sort<PurchaseSortKey>;

export const PURCHASE_SORT: PurchaseSort = { key: "date", descending: true };

export const PURCHASE_DESCENDING: ReadonlySet<PurchaseSortKey> = new Set([
  "date",
  "quantity",
  "paid",
  "per",
]);

const PURCHASE_VALUES: Record<PurchaseSortKey, (point: PricePoint) => string | number | null> = {
  date: ({ date }) => date,
  store: ({ payee }) => payee,
  quantity: ({ quantity }) => quantity,
  paid: ({ lineTotal }) => lineTotal,
  per: ({ pricePerBase }) => pricePerBase,
};

export const sortPurchases = (points: readonly PricePoint[], { key, descending }: PurchaseSort) =>
  points.toReversed().toSorted((a, b) => {
    const valueOf = PURCHASE_VALUES[key];
    const left = valueOf(a);
    const right = valueOf(b);

    if (left === null || right === null) {
      return Number(left === null) - Number(right === null);
    }

    return (descending ? -1 : 1) * compareValues(left, right);
  });

export const matchesPurchase = (point: PricePoint, query: string) => {
  const q = query.trim().toLowerCase();

  return q === "" || (point.payee ?? "No store").toLowerCase().includes(q);
};

export const quantityText = (quantity: number, unit: Unit) => {
  const shown = displayUnit(unit);
  const amount = quantity / shown.factor;
  const rounded = Math.round(amount * 10) / 10;

  return `${rounded.toLocaleString()} ${dimensionOf(unit) === "count" ? UNIT_LABELS[unit] : shown.label}`;
};
