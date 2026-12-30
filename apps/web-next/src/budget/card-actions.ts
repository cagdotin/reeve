import type { Category, CategoryGroup } from "@reeve/contract";
import { monthName } from "@reeve/contract/targets";
import type { IconData } from "@reeve/ui-next/icon";
import { Eye, EyeOff, Pencil, Plus, Target, Trash2 } from "@reeve/ui-next/icons";
import { CategoryRequestSchema } from "#categories/request";
import { BudgetAskSchema } from "./ask.ts";
import type { BudgetAsk } from "./ask.ts";
import { BudgetWriteSchema } from "./writes.ts";

export interface CardAction {
  readonly label: string;
  readonly icon?: IconData;
  readonly danger?: boolean;
  readonly ask: BudgetAsk;
}

export interface CategoryCardFacts {
  readonly category: Category;
  readonly group: CategoryGroup;
  readonly level: number;
  readonly maxDepth: number;
  readonly months: readonly string[];
  readonly month: string;
  readonly canTarget: boolean;
  readonly targeted: boolean;
}

const asking = (request: Parameters<typeof BudgetAskSchema.Category>[0]["request"]) =>
  BudgetAskSchema.Category({ request });

export const categoryActions = (facts: CategoryCardFacts): readonly CardAction[] => {
  const { canTarget, category, group, level, maxDepth, month, months, targeted } = facts;

  const nesting: readonly CardAction[] =
    level + 1 < maxDepth
      ? [
          {
            label: "Add subcategory",
            icon: Plus,
            ask: asking(CategoryRequestSchema.CreatingCategory({ group, parent: category })),
          },
        ]
      : [];

  const targeting: readonly CardAction[] = canTarget
    ? [
        {
          label: targeted ? "Edit targets…" : "Set a target…",
          icon: Target,
          ask: BudgetAskSchema.Targets({ request: { category, month } }),
        },
        ...months.map((each) => ({
          label: `Apply targets to ${monthName(each)}`,
          ask: BudgetAskSchema.Write({
            write: BudgetWriteSchema.ApplyCategoryTargets({ month: each, category: category.id }),
          }),
        })),
      ]
    : [];

  return [
    {
      label: "Edit…",
      icon: Pencil,
      ask: asking(CategoryRequestSchema.EditingCategory({ category })),
    },
    ...nesting,
    ...targeting,
    {
      label: category.hidden ? "Show" : "Hide",
      icon: category.hidden ? Eye : EyeOff,
      ask: BudgetAskSchema.Write({
        write: BudgetWriteSchema.HideCategory({ category: category.id, hidden: !category.hidden }),
      }),
    },
    {
      label: "Delete",
      icon: Trash2,
      danger: true,
      ask: asking(CategoryRequestSchema.DeletingCategory({ category, group })),
    },
  ];
};

export interface GroupActions {
  readonly beforeNote: readonly CardAction[];
  readonly afterNote: readonly CardAction[];
}

export const groupActions = (group: CategoryGroup, months: readonly string[]): GroupActions => ({
  beforeNote: [
    { label: "Edit…", icon: Pencil, ask: asking(CategoryRequestSchema.EditingGroup({ group })) },
    {
      label: "Add category",
      icon: Plus,
      ask: asking(CategoryRequestSchema.CreatingCategory({ group, parent: null })),
    },
  ],
  afterNote: group.isIncome
    ? []
    : [
        ...months.map((month) => ({
          label: `Apply targets to ${monthName(month)}`,
          ask: BudgetAskSchema.Write({
            write: BudgetWriteSchema.ApplyGroupTargets({ month, group: group.id }),
          }),
        })),
        {
          label: group.hidden ? "Show" : "Hide",
          icon: group.hidden ? Eye : EyeOff,
          ask: BudgetAskSchema.Write({
            write: BudgetWriteSchema.HideGroup({ group: group.id, hidden: !group.hidden }),
          }),
        },
        {
          label: "Delete",
          icon: Trash2,
          danger: true,
          ask: asking(CategoryRequestSchema.DeletingGroup({ group })),
        },
      ],
});
