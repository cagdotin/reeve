import type { ScheduleActivity } from "@reeve/contract/catalog";
import { Schema } from "effect";
import {
  CalendarCheck2,
  Check,
  FastForward,
  List,
  Pencil,
  RotateCcw,
  SendHorizontal,
  Trash2,
  WandSparkles,
} from "@reeve/ui-next/icons";
import type { MenuEntry, MenuGroup } from "@reeve/ui-next/menu";
import { scopeSearch } from "#accounts/scope";
import { AppRoute } from "#routes";
import { canPost, isRecurring } from "./schedules.ts";

export const RowActionSchema = Schema.Literals([
  "post",
  "postToday",
  "skip",
  "complete",
  "restore",
]);

export type RowAction = typeof RowActionSchema.Type;

export const isRowAction = Schema.is(RowActionSchema);

const lifecycle = (row: ScheduleActivity): readonly MenuEntry[] => {
  if (row.completed) {
    return [{ value: "restore", label: "Restore", icon: RotateCcw }];
  }

  return [
    ...(canPost(row)
      ? [
          { value: "post", label: "Post transaction", icon: SendHorizontal },
          { value: "postToday", label: "Post transaction today", icon: CalendarCheck2 },
        ]
      : []),
    ...(isRecurring(row) ? [{ value: "skip", label: "Skip next date", icon: FastForward }] : []),
    { value: "complete", label: "Complete", icon: Check },
  ];
};

const places = (row: ScheduleActivity, scope: string): readonly MenuEntry[] =>
  row.payeeId === null
    ? []
    : [
        {
          value: "transactions",
          label: "View transactions",
          icon: List,
          href: AppRoute.Register.href({
            params: { account: row.accountId ?? "all" },
            search: { payees: [row.payeeId] },
          }),
        },
        {
          value: "rules",
          label: "View rules",
          icon: WandSparkles,
          href: AppRoute.Rules.href({ search: { payee: [row.payeeId], ...scopeSearch(scope) } }),
        },
      ];

export const scheduleMenu = (row: ScheduleActivity, scope: string): readonly MenuGroup[] => [
  {
    id: "open",
    items: [
      ...lifecycle(row),
      { value: "edit", label: "Edit…", icon: Pencil },
      ...places(row, scope),
    ],
  },
  {
    id: "delete",
    separated: true,
    items: [{ value: "delete", label: "Delete…", icon: Trash2, danger: true }],
  },
];
