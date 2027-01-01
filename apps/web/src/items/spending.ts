import type { Output } from "@reeve/contract/operations";
import { daysInMonth } from "@reeve/contract/rules";
import { spanOf } from "#reports/frames";
import type { TimeFrame } from "@reeve/contract/report-inputs";

export const GROUP_KEYS = ["item_category", "product", "store"] as const;

export type GroupBy = (typeof GROUP_KEYS)[number];

export const GROUPS = [
  { value: "item_category", label: "Item category", plural: "Item categories" },
  { value: "product", label: "Product", plural: "Products" },
  { value: "store", label: "Store", plural: "Stores" },
] as const;

export const groupWords = (groupBy: GroupBy) => {
  const [first] = GROUPS;
  return GROUPS.find(({ value }) => value === groupBy) ?? first;
};

export type SpendingGroup = Output<"item_spending">["groups"][number];

export const frameDays = (frame: TimeFrame) => {
  const { end, start } = spanOf(frame);
  return { from: `${start}-01`, to: `${end}-${daysInMonth(end)}` };
};

export const largestFirst = (groups: readonly SpendingGroup[]) =>
  groups.toSorted((a, b) => b.amount - a.amount);

export const CHARTED = 12;

export const shareText = (amount: number, total: number) =>
  total === 0 ? "—" : `${((amount / total) * 100).toFixed(1)}%`;
