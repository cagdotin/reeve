import type { PayeeActivity, PayeeOverview } from "@reeve/contract";
import type { FacetValue } from "#components/facet-values";
import type { Sort } from "#components/insights";
import {
  byName,
  facetGroups,
  flags,
  named,
  mentions,
  passesFacets,
  sortRows,
} from "#components/rows";
import type { Facet } from "#components/rows";

export const DEFAULT_MONTHS = 1;

const REPEAT = 3;

export type PayeeSortKey = "name" | "category" | "rules" | "transactions" | "spent" | "last";

export type PayeeSort = Sort<PayeeSortKey>;

export const DEFAULT_SORT: PayeeSort = { key: "last", descending: true };

export const DESCENDING_FIRST: ReadonlySet<PayeeSortKey> = new Set([
  "rules",
  "transactions",
  "spent",
  "last",
]);

const SORT_VALUE: Record<PayeeSortKey, (row: PayeeActivity) => string | number | null> = {
  name: (row) => row.name,
  category: (row) => categorySummary(row.categories)?.label ?? null,
  rules: (row) => row.ruleCount,
  transactions: (row) => row.rangeTransactions,
  spent: (row) => row.rangeSpent,
  last: (row) => row.lastTransaction,
};

export const sortPayees = (rows: readonly PayeeActivity[], sort: PayeeSort) =>
  sortRows(rows, sort, SORT_VALUE, byName);

export const categorySummary = (categories: PayeeActivity["categories"]) => {
  const [top] = categories;
  if (top === undefined) {
    return null;
  }
  const total = categories.reduce((sum, each) => sum + each.transactions, 0);
  if (categories.length > 1 && top.transactions * 2 <= total) {
    return { label: "Mixed", others: 0, mixed: true };
  }
  return { label: top.name, others: categories.length - 1, mixed: false };
};

const FACETS: readonly Facet<PayeeActivity>[] = [
  flags("rules", "Rules", [
    { value: "none", label: "No rule", holds: (row) => row.ruleCount === 0 },
    { value: "one", label: "One rule", holds: (row) => row.ruleCount === 1 },
    { value: "several", label: "Several rules", holds: (row) => row.ruleCount > 1 },
    {
      value: "duplicates",
      label: "Duplicate rules",
      holds: (row) => row.duplicateRules,
    },
    {
      value: "disagrees",
      label: "Rule disagrees with recent use",
      holds: (row) => row.ruleDisagrees,
    },
  ]),
  flags("activity", "Use, all time", [
    {
      value: "unused",
      label: "Never used",
      holds: (row) => row.transactionCount === 0,
    },
    { value: "once", label: "Used once", holds: (row) => row.transactionCount === 1 },
    {
      value: "few",
      label: "Used twice",
      holds: (row) => row.transactionCount === 2,
    },
    {
      value: "repeat",
      label: `Used ${REPEAT}+ times`,
      holds: (row) => row.transactionCount >= REPEAT,
    },
  ]),
  flags("details", "Details", [
    { value: "new", label: "New in this range", holds: (row) => row.newInRange },
    { value: "favorite", label: "Favorite", holds: (row) => row.favorite },
    { value: "scheduled", label: "On a schedule", holds: (row) => row.scheduled },
    {
      value: "described",
      label: "Has a description",
      holds: (row) => row.description !== null,
    },
    {
      value: "undescribed",
      label: "No description",
      holds: (row) => row.description === null,
    },
    {
      value: "not-learning",
      label: "Not learning",
      holds: (row) => !row.learnCategories,
    },
  ]),
  named("category", "Category", ({ categories }) =>
    categories.map(({ id, name }) => ({ value: id, label: name })),
  ),
];

export const payeeFilterGroups = (rows: readonly PayeeActivity[]) => facetGroups(FACETS, rows);

export const passesFilters = (row: PayeeActivity, filters: FacetValue) =>
  passesFacets(FACETS, row, filters);

export const matchesSearch = ({ description, name }: PayeeActivity, query: string) =>
  mentions([name, description], query);

export const attentionItems = (attention: PayeeOverview["attention"]) => [
  {
    id: "unused",
    open: "never used",
    done: "No unused payees",
    count: attention.unused,
    filters: { activity: ["unused"] },
  },
  {
    id: "repeat",
    open: `used ${REPEAT}+ times without a rule`,
    done: "Every repeat payee has a rule",
    count: attention.repeatWithoutRule,
    filters: { activity: ["repeat"], rules: ["none"] },
  },
  {
    id: "duplicates",
    open: "with duplicate rules",
    done: "No duplicate rules",
    count: attention.duplicateRules,
    filters: { rules: ["duplicates"] },
  },
  {
    id: "disagrees",
    open: "whose rule disagrees with recent use",
    done: "Rules match recent use",
    count: attention.ruleDisagrees,
    filters: { rules: ["disagrees"] },
  },
];
