import type { CategoryGroup } from "@reeve/contract";
import type { ItemCategory } from "@reeve/contract/catalog";
import { isUnit, UNITS } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { FolderTree, Tag } from "@reeve/ui-next/icons";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { categoryChoices } from "#categories/options";
import { itemCategoryItems, UNIT_LABELS } from "../measures.ts";

const CELL_SELECT =
  "h-7 min-h-7 sm:min-h-7 min-w-0 gap-1 border-transparent bg-transparent px-1.5 text-xs shadow-none not-dark:bg-transparent hover:border-input dark:bg-transparent before:hidden sm:text-xs *:data-[slot=select-icon]:opacity-0 hover:*:data-[slot=select-icon]:opacity-100 focus-visible:*:data-[slot=select-icon]:opacity-100 data-popup-open:*:data-[slot=select-icon]:opacity-100";

const NONE = "none";

const chosen = (value: string) => (value === NONE ? null : value);

export interface CellSelectOptions<M, Value extends string> {
  readonly key: string;
  readonly value: Value | null;
  readonly class?: string;
  readonly onPick: (value: Value | null) => M;
}

export interface KindSelectOptions<M, Kind extends string> {
  readonly key: string;
  readonly items: readonly { readonly value: Kind; readonly label: string }[];
  readonly value: Kind;
  readonly onPick: (kind: Kind) => M;
}

export const KindSelect = <M, Kind extends string>(
  h: Html.H<M>,
  { items, key, onPick, value }: KindSelectOptions<M, Kind>,
) =>
  ChoiceSelect(h, {
    key,
    props: { label: "Kind", class: cn(CELL_SELECT, "w-24 shrink-0"), items, value },
    onEmit: {
      Picked: (event) => {
        const picked = items.find((item) => item.value === event.value);

        return picked === undefined ? undefined : onPick(picked.value);
      },
    },
  });

const UNIT_ITEMS = [
  { value: NONE, label: "—" },
  ...UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit] })),
];

export const UnitSelect = <M>(h: Html.H<M>, options: CellSelectOptions<M, Unit>) =>
  ChoiceSelect(h, {
    key: options.key,
    props: {
      label: "Unit",
      class: cn(CELL_SELECT, options.class),
      items: UNIT_ITEMS,
      value: options.value ?? NONE,
    },
    onEmit: { Picked: ({ value }) => options.onPick(isUnit(value) ? value : null) },
  });

export interface ItemCategorySelectOptions<M> extends CellSelectOptions<M, string> {
  readonly categories: readonly ItemCategory[];
  readonly effective: string | null;
}

export const ItemCategorySelect = <M>(h: Html.H<M>, options: ItemCategorySelectOptions<M>) => {
  const { categories, effective, value } = options;
  const nameOf = (id: string | null) => categories.find((each) => each.id === id)?.name;

  return ChoiceSelect(h, {
    key: options.key,
    props: {
      label: "Item category",
      class: CELL_SELECT,
      icon: FolderTree,
      leading: {
        value: NONE,
        label: effective === null ? "None" : `From the product (${nameOf(effective) ?? "…"})`,
      },
      items: itemCategoryItems(categories),
      value: value ?? NONE,
      shown:
        value === null
          ? { text: nameOf(effective) ?? "Item category…", class: "text-muted-foreground" }
          : { text: nameOf(value) ?? "", class: "" },
    },
    onEmit: { Picked: (event) => options.onPick(chosen(event.value)) },
  });
};

export interface BudgetCategorySelectOptions<M> extends CellSelectOptions<M, string> {
  readonly groups: readonly CategoryGroup[];
  readonly effective: string | null;
  readonly inheritLabel?: string;
  readonly placeholder?: string;
}

export const BudgetCategorySelect = <M>(h: Html.H<M>, options: BudgetCategorySelectOptions<M>) => {
  const { effective, value } = options;

  const inherited =
    effective === null
      ? { text: options.placeholder ?? "Budget category…", class: "text-warning-foreground" }
      : { text: effective, class: "text-muted-foreground" };

  return ChoiceSelect(h, {
    key: options.key,
    props: {
      label: "Budget category",
      class: cn(CELL_SELECT, options.class),
      icon: Tag,
      leading: { value: NONE, label: options.inheritLabel ?? "Inherit from the item category" },
      items: categoryChoices({ groups: options.groups }),
      value: value ?? NONE,
      shown: value === null ? inherited : { text: effective ?? "", class: "" },
    },
    onEmit: { Picked: (event) => options.onPick(chosen(event.value)) },
  });
};
