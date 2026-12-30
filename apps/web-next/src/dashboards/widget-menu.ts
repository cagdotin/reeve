import type { MenuEntry, MenuGroup } from "@reeve/ui-next/menu";
import type { WidgetTarget } from "./widget-specs.ts";

export const COPY = "copy:";

export interface WidgetMenuInput {
  readonly target: WidgetTarget | null;
  readonly openLabel: string | undefined;
  readonly configurable: boolean;
  readonly dashboards: readonly { readonly id: string; readonly name: string }[];
}

export const widgetMenu = ({
  configurable,
  dashboards,
  openLabel,
  target,
}: WidgetMenuInput): readonly MenuGroup[] => {
  const open: readonly MenuEntry[] =
    target === null ? [] : [{ value: "open", label: openLabel ?? target.label, href: target.href }];

  return [
    {
      id: "widget",
      items: [
        ...open,
        ...(configurable ? [{ value: "settings", label: "Widget settings…" }] : []),
        {
          value: "copy",
          label: "Copy to dashboard",
          submenu: dashboards.map(({ id, name }) => ({ value: `${COPY}${id}`, label: name })),
        },
      ],
    },
    {
      id: "remove",
      separated: true,
      items: [{ value: "remove", label: "Remove", danger: true }],
    },
  ];
};
