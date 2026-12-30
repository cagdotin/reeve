import type { MenuGroup } from "@reeve/ui-next/menu";
import { MONTH_COUNTS } from "./months.ts";

export interface ViewMenuFacts {
  readonly phone: boolean;
  readonly count: number;
  readonly showHidden: boolean;
  readonly anyFolded: boolean;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

export const viewMenu = (facts: ViewMenuFacts): readonly MenuGroup[] => [
  {
    id: "months",
    items: [
      {
        value: "previous",
        label: "Previous month",
        hint: "←",
        hintTone: "shortcut",
        keepsOpen: true,
        disabled: !facts.canGoBack,
      },
      {
        value: "this",
        label: "This month",
        hint: "T",
        hintTone: "shortcut",
        keepsOpen: true,
      },
      {
        value: "next",
        label: "Next month",
        hint: "→",
        hintTone: "shortcut",
        keepsOpen: true,
        disabled: !facts.canGoForward,
      },
    ],
  },
  ...(facts.phone
    ? []
    : [
        {
          id: "count",
          label: "Months shown",
          separated: true,
          items: MONTH_COUNTS.map((each) => ({
            value: String(each),
            label: each === 1 ? "1 month" : `${each} months`,
            kind: "radio" as const,
            checked: each === facts.count,
            keepsOpen: true,
          })),
        },
      ]),
  {
    id: "rows",
    separated: true,
    items: [
      {
        value: "hidden",
        label: "Show hidden categories",
        kind: "check",
        checked: facts.showHidden,
      },
      {
        value: "fold",
        label: facts.anyFolded ? "Expand all" : "Collapse all",
        keepsOpen: true,
      },
    ],
  },
];
