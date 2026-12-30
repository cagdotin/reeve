import {
  Autocomplete,
  AutocompleteCollection,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@reeve/ui/components/autocomplete";
import { useState } from "react";
import type { ChoiceItem } from "@/components/choice-select";
import { findItem } from "@/components/picker-items";
import type { PickerGroup, PickerItem } from "@/components/picker-items";
import { indentStyle } from "@/lib/categories";

export const Picker = ({
  groups,
  value,
  onChange,
  placeholder,
  label,
  autoFocus = false,
  className,
}: {
  groups: readonly PickerGroup[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
  className?: string | undefined;
}) => (
  <Autocomplete
    items={groups as PickerGroup[]}
    value={value}
    onValueChange={(next, details) => {
      if (details.reason !== "escape-key") {
        onChange(next);
      }
    }}
    itemToStringValue={(item: unknown) => (item as PickerItem).label}
    autoHighlight
    openOnInputClick
  >
    <AutocompleteInput
      aria-label={label}
      placeholder={placeholder}
      autoFocus={autoFocus}
      className={className}
    />
    <AutocompletePopup className="min-w-56">
      <AutocompleteEmpty>No matches</AutocompleteEmpty>
      <AutocompleteList>
        {(group: PickerGroup) => (
          <AutocompleteGroup key={group.value} items={group.items as PickerItem[]}>
            {group.value !== "" && <AutocompleteGroupLabel>{group.value}</AutocompleteGroupLabel>}
            <AutocompleteCollection>
              {(item: PickerItem) => (
                <AutocompleteItem key={item.value} value={item}>
                  <span className="truncate" style={indentStyle(item.depth)}>
                    {item.label}
                  </span>
                </AutocompleteItem>
              )}
            </AutocompleteCollection>
          </AutocompleteGroup>
        )}
      </AutocompleteList>
    </AutocompletePopup>
  </Autocomplete>
);

const groupsOf = (items: readonly ChoiceItem<string>[]) => {
  const groups: { value: string; items: PickerItem[] }[] = [];

  for (const item of items) {
    const group = item.group ?? "";
    const last = groups.at(-1);

    if (last?.value === group) {
      last.items.push(item);
    } else {
      groups.push({ value: group, items: [item] });
    }
  }

  return groups;
};

export const ChoicePicker = <T extends string>({
  items,
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  items: readonly ChoiceItem<T>[];
  value: T | null;
  onChange: (value: T | null) => void;
  placeholder?: string;
  label: string;
  className?: string;
}) => {
  const [typed, setTyped] = useState<string | null>(null);
  const groups = groupsOf(items);
  const picked = items.find((item) => item.value === value)?.label ?? "";

  return (
    <div
      className={className}
      onBlur={() => {
        setTyped(null);
      }}
    >
      <Picker
        groups={groups}
        value={typed ?? picked}
        onChange={(text) => {
          setTyped(text);

          if (text.trim() === "") {
            onChange(null);
          }

          const match = findItem(groups, text);

          if (match !== undefined) {
            onChange(match.value as T);
          }
        }}
        label={label}
        {...(placeholder === undefined ? {} : { placeholder })}
      />
    </div>
  );
};
