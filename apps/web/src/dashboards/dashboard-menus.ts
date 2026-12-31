import type { DashboardPage } from "@reeve/contract/catalog";
import { Check, Plus } from "@reeve/ui/icons";
import type { MenuGroup } from "@reeve/ui/menu";
import { plural } from "#components/plural";

export const NEW_DASHBOARD = "new";

export const SHOW = "show:";

export const selectorMenu = (
  dashboards: readonly DashboardPage[],
  shown: string,
): readonly MenuGroup[] => [
  {
    id: "dashboards",
    label: "Dashboards",
    items: dashboards.map(({ id, isDefault, name }) => ({
      value: `${SHOW}${id}`,
      label: name,
      icon: Check,
      iconHidden: id !== shown,
      hint: isDefault ? "Default" : undefined,
      hintTone: "muted" as const,
    })),
  },
  {
    id: "new",
    separated: true,
    items: [{ value: NEW_DASHBOARD, label: "New dashboard…", icon: Plus }],
  },
];

export const actionsMenu = (
  dashboards: readonly DashboardPage[],
  shown: DashboardPage,
): readonly MenuGroup[] => {
  const index = dashboards.findIndex(({ id }) => id === shown.id);
  const only = dashboards.length <= 1;
  return [
    {
      id: "shown",
      items: [
        { value: "rename", label: "Rename…" },
        { value: "duplicate", label: "Duplicate…" },
        {
          value: "default",
          label: shown.isDefault ? "Opens by default" : "Open by default",
          disabled: shown.isDefault,
        },
      ],
    },
    ...(only
      ? []
      : [
          {
            id: "order",
            separated: true,
            items: [
              { value: "earlier", label: "Move earlier", disabled: index === 0 },
              { value: "later", label: "Move later", disabled: index === dashboards.length - 1 },
            ],
          },
        ]),
    {
      id: "remove",
      separated: true,
      items: [
        { value: "reset", label: "Reset to Today’s widgets…" },
        { value: "delete", label: "Delete…", danger: true, disabled: only },
      ],
    },
  ];
};

type Question = "reset" | "delete";

export const questionOf = (
  question: Question,
  dashboards: readonly DashboardPage[],
  { id, isDefault, name, widgets }: DashboardPage,
) => {
  const count = plural(widgets.length, "widget");
  if (question === "reset") {
    return {
      title: `Reset “${name}”?`,
      description: `Its ${count} are replaced with the widgets Today starts with. You can undo this.`,
      action: "Reset",
    };
  }
  const heir = isDefault ? dashboards.find((each) => each.id !== id) : undefined;
  const lost =
    widgets.length === 0
      ? "The empty dashboard is deleted."
      : `The dashboard and its ${count} are deleted; saved reports stay.`;
  const next = heir === undefined ? "" : ` “${heir.name}” opens by default instead.`;
  return {
    title: `Delete “${name}”?`,
    description: `${lost}${next} You can undo this.`,
    action: "Delete",
  };
};
