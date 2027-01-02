import { UNITS } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { cellSelectClass, ChoiceSelect } from "@reeve/ui/select";
import { UNIT_LABELS } from "../measures.ts";

const NONE = "none";

interface CellSelectOptions<M, Value extends string> {
  readonly key: string;
  readonly value: Value | null;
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
    class: "w-full",
    items: UNIT_ITEMS,
    value: options.value ?? NONE,
    onPick: (value) => options.onPick(value === "none" ? null : value),
  });
