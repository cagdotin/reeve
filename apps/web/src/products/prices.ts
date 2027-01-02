import type { PricePoint } from "@reeve/contract/catalog";
import { dimensionOf } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";
import { daysBetween } from "@reeve/contract/rules";
import type { Sort } from "#components/insights";
import { sortRows } from "#components/rows";
import { displayUnit, UNIT_LABELS } from "#receipts/measures";

export const FRESH_DAYS = 180;

const CHART_STORES = 7;

const NO_STORE = "none";

export const signedPercent = (percent: number) =>
  `${percent > 0 ? "+" : "−"}${(Math.round(Math.abs(percent) * 10) / 10).toFixed(Math.abs(percent) < 10 ? 1 : 0)}%`;

export const priceText = (
  price: number,
  unit: Unit,
  format: (amount: number) => string,
): string => {
  const shown = displayUnit(unit);
  return `${format(Math.round(price * shown.factor))} / ${shown.label}`;
};

type PricedPoint = PricePoint & { readonly pricePerBase: number };

interface PriceMove {
  readonly latest: PricedPoint;
  readonly before: PricedPoint | null;
}

const priced = (points: readonly PricePoint[]) =>
  points.filter((point): point is PricedPoint => (point.pricePerBase ?? 0) > 0);

export const pricedDays = (points: readonly PricePoint[]) =>
  new Set(priced(points).map(({ date }) => date)).size;

export const priceMove = (points: readonly PricePoint[]): PriceMove | null => {
  const all = priced(points);
  const latest = all.at(-1);
  if (latest === undefined) {
    return null;
  }
  const before = all
    .slice(0, -1)
    .findLast(
      ({ date, payeeId, productId }) =>
        date < latest.date && payeeId === latest.payeeId && productId === latest.productId,
    );
  return { latest, before: before ?? null };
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

export const storeKey = (payeeId: string | null) => payeeId ?? NO_STORE;

export type StoreSlots = ReadonlyMap<string, number>;

export const storeSlots = (points: readonly PricePoint[]): StoreSlots => {
  const ranked = [...Map.groupBy(priced(points), ({ payeeId }) => storeKey(payeeId))].toSorted(
    ([, a], [, b]) => b.length - a.length || (a[0]?.payee ?? "").localeCompare(b[0]?.payee ?? ""),
  );
  return new Map(ranked.map(([key], rank) => [key, Math.min(rank, CHART_STORES)]));
};

interface StoreSeries {
  readonly slot: number;
  readonly name: string;
  readonly prices: readonly (number | null)[];
}

interface PriceSeries {
  readonly dates: readonly string[];
  readonly stores: readonly StoreSeries[];
}

export const priceSeries = (
  points: readonly PricePoint[],
  unit: Unit,
  slots: StoreSlots,
): PriceSeries => {
  const { factor } = displayUnit(unit);
  const names = new Map<number, string>();
  const days = new Map<string, Map<number, number>>();
  for (const { date, payee, payeeId, pricePerBase } of priced(points)) {
    const slot = slots.get(storeKey(payeeId)) ?? CHART_STORES;
    names.set(slot, slot === CHART_STORES ? "Other stores" : (payee ?? "No store"));
    const prices = days.get(date) ?? new Map<number, number>();
    prices.set(slot, Math.round(pricePerBase * factor));
    days.set(date, prices);
  }
  return {
    dates: [...days.keys()],
    stores: [...names]
      .toSorted(([a], [b]) => a - b)
      .map(([slot, name]) => ({
        slot,
        name,
        prices: [...days.values()].map((prices) => prices.get(slot) ?? null),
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

export const sortPurchases = (points: readonly PricePoint[], sort: PurchaseSort) =>
  sortRows(points.toReversed(), sort, PURCHASE_VALUES, () => 0);

export const quantityText = (quantity: number, unit: Unit) => {
  const shown = displayUnit(unit);
  const amount = quantity / shown.factor;
  const rounded = Math.round(amount * 10) / 10;
  return `${rounded.toLocaleString()} ${dimensionOf(unit) === "count" ? UNIT_LABELS[unit] : shown.label}`;
};
