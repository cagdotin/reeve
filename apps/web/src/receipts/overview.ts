import type { ReceiptCheck, ReceiptOverview } from "@reeve/contract/catalog";
import type { AttentionCheck } from "#components/attention";
import { plural } from "#components/plural";

interface ReceiptAttention extends AttentionCheck {
  readonly check: ReceiptCheck;
}

export const attentionItems = (
  attention: ReceiptOverview["attention"],
  format: (amount: number) => string,
): ReceiptAttention[] => [
  {
    id: "off",
    check: "off",
    count: attention.off,
    open: `don't add up, ${format(attention.offAmount)} off in all`,
    title: "Their lines and adjustments miss the total by more than a cent.",
  },
  {
    id: "no_lines",
    check: "no_lines",
    count: attention.noLines,
    open: attention.noLines === 1 ? "has no lines yet" : "have no lines yet",
    title: "A total with nothing on it: it says nothing about what was bought.",
  },
  {
    id: "no_payment",
    check: "no_payment",
    count: attention.noPayment,
    open: "not tied to a payment",
    title:
      "No transaction pays them, or the payments linked don't match the total. A cash purchase needs a transaction on a cash account to link to. A zero total has nothing to pay and stays here.",
  },
  {
    id: "uncategorized",
    check: "uncategorized_lines",
    count: attention.uncategorizedLines,
    open: `with ${plural(attention.uncategorizedLineCount, "line")} to categorize`,
    title: "Lines with no budget category of their own or through an item category or product.",
  },
  {
    id: "unapplied",
    check: "unapplied",
    count: attention.unapplied,
    open: "matched but not applied",
    title:
      "Paid, but the transaction does not carry the receipt's split. One you split by hand on purpose also reads this way: applying rewrites it.",
  },
  {
    id: "duplicate",
    check: "possible_duplicate",
    count: attention.possibleDuplicates,
    open: "may be the same receipt added twice",
    title:
      "The same day and total as another receipt, and the same or a similar store, or none. Both count in item spending: delete the copy, or link each to its own transaction.",
  },
  {
    id: "mismatch",
    check: "line_mismatch",
    count: attention.lineMismatch,
    open: "with a line that differs from quantity × price",
    title: "A line's total is more than a cent from its quantity × price: often a misread number.",
  },
  {
    id: "old",
    check: "old",
    count: attention.old,
    open: `unfinished after ${attention.oldDays} days`,
    title: `Dated more than ${attention.oldDays} days ago and not finished. They also count in the checks above.`,
  },
];

const TOP = 6;

export const topStores = (stores: ReceiptOverview["stores"]) =>
  stores.filter((store) => store.spent > 0).slice(0, TOP);

export const topCategories = (categories: ReceiptOverview["categories"]) =>
  categories.filter((category) => category.spent > 0).slice(0, TOP);

export const OTHER = "other";

const STACKED = 5;

interface StackPart {
  readonly key: string;
  readonly name: string;
  readonly slot: number;
  readonly spent: number;
}

interface StackMonth {
  readonly month: string;
  readonly total: number;
  readonly parts: readonly StackPart[];
}

interface CategoryStack {
  readonly legend: readonly Omit<StackPart, "spent">[];
  readonly months: readonly StackMonth[];
}

const keyOf = (id: string | null) => id ?? "none";

export const categoryStack = (months: ReceiptOverview["months"]): CategoryStack => {
  const overall = new Map<string, number>();
  for (const month of months) {
    for (const part of month.categories) {
      overall.set(keyOf(part.id), (overall.get(keyOf(part.id)) ?? 0) + part.spent);
    }
  }
  const named = new Map(
    months.flatMap((month) => month.categories.map((each) => [keyOf(each.id), each.name] as const)),
  );
  const ranked = [...overall]
    .filter(([, spent]) => spent > 0)
    .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([key]) => key);
  const legend = ranked
    .slice(0, STACKED)
    .map((key, slot) => ({ key, name: named.get(key) ?? "", slot }));
  const fold = ranked.length > STACKED;
  const other = { key: OTHER, name: "Other", slot: STACKED };
  return {
    legend: fold ? [...legend, other] : legend,
    months: months.map((month) => {
      const spent = new Map<string, number>();
      for (const part of month.categories) {
        const key = keyOf(part.id);
        const shown = legend.some((each) => each.key === key) ? key : OTHER;
        spent.set(shown, (spent.get(shown) ?? 0) + Math.max(0, part.spent));
      }

      const parts = [...legend, other].flatMap((each) => {
        const value = spent.get(each.key) ?? 0;
        return value > 0 ? [{ ...each, spent: value }] : [];
      });

      return {
        month: month.month,
        total: parts.reduce((sum, part) => sum + part.spent, 0),
        parts,
      };
    }),
  };
};

export const coverageShare = ({ recorded, covered }: ReceiptOverview["coverage"]) =>
  recorded <= 0 ? null : Math.min(100, Math.max(0, Math.round((covered / recorded) * 100)));
