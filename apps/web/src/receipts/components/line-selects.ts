import type { ItemCategory } from "@reeve/contract/catalog";
import { UNITS } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { FolderTree } from "@reeve/ui/icons";
import { cellSelectClass, ChoiceSelect } from "@reeve/ui/select";
import { itemCategoryItems, UNIT_LABELS } from "../measures.ts";

const NONE = "none";

const chosen = (value: string) => (value === NONE ? null : value);

interface CellSelectOptions<M, Value extends string> {
  readonly key: string;
  readonly value: Value | null;
  readonly class?: string;
  readonly onPick: (value: Value | null) => M;
}

interface KindSelectOptions<M, Kind extends string> {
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
    label: "Kind",
    class: cellSelectClass("w-24 shrink-0"),
    items,
    value,
    onPick,
  });

const UNIT_ITEMS = [
  { value: "none" as const, label: "—" },
  ...UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit] })),
];

export const UnitSelect = <M>(h: Html.H<M>, options: CellSelectOptions<M, Unit>) =>
  ChoiceSelect(h, {
    key: options.key,
    label: "Unit",
    class: cellSelectClass(options.class),
    items: UNIT_ITEMS,
    value: options.value ?? NONE,
    onPick: (value) => options.onPick(value === "none" ? null : value),
  });

interface ItemCategorySelectOptions<M> extends CellSelectOptions<M, string> {
  readonly categories: readonly ItemCategory[];
  readonly effective: string | null;
}

export const ItemCategorySelect = <M>(h: Html.H<M>, options: ItemCategorySelectOptions<M>) => {
  const { categories, effective, value } = options;
  const nameOf = (id: string | null) => categories.find((each) => each.id === id)?.name;
  return ChoiceSelect(h, {
    key: options.key,
    label: "Item category",
    class: cellSelectClass(),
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
    onPick: (event) => options.onPick(chosen(event)),
  });
};
