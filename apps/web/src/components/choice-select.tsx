import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxValue,
} from "@reeve/ui/components/combobox";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@reeve/ui/components/select";
import { indentStyle } from "@/lib/categories";
import { present } from "../lib/present.ts";

export interface ChoiceItem<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly depth?: number;
  readonly group?: string;
}

interface Section<T extends string> {
  readonly group: string | undefined;
  readonly items: ChoiceItem<T>[];
}

const sectionsOf = <T extends string>(items: readonly ChoiceItem<T>[]) => {
  const sections: Section<T>[] = [];

  for (const item of items) {
    const last = sections.at(-1);

    if (last !== undefined && last.group === item.group) {
      last.items.push(item);
    } else {
      sections.push({ group: item.group, items: [item] });
    }
  }

  return sections;
};

export const ChoiceItems = <T extends string>({ items }: { items: readonly ChoiceItem<T>[] }) => {
  const sections = sectionsOf(items);

  const render = (item: ChoiceItem<T>) => (
    <SelectItem key={item.value} value={item.value}>
      <span className="truncate" style={indentStyle(item.depth)}>
        {item.label}
      </span>
    </SelectItem>
  );

  return sections.map((section) =>
    section.group === undefined ? (
      section.items.map(render)
    ) : (
      <SelectGroup key={present(section.items[0]).value}>
        <SelectGroupLabel>{section.group}</SelectGroupLabel>
        {section.items.map(render)}
      </SelectGroup>
    ),
  );
};

export const ChoiceSelect = <T extends string>({
  items,
  value,
  onChange,
  placeholder,
  className,
  label,
}: {
  items: readonly ChoiceItem<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) => (
  <Select
    items={items}
    value={value}
    onValueChange={(next) => {
      if (next !== null) {
        onChange(next);
      }
    }}
  >
    <SelectTrigger className={className} aria-label={label}>
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectPopup>
      <ChoiceItems items={items} />
    </SelectPopup>
  </Select>
);

const ChoicePopup = <T extends string>() => (
  <ComboboxPopup className="min-w-56">
    <ComboboxEmpty>No matches</ComboboxEmpty>
    <ComboboxList>
      {(section: Section<T>) => (
        <ComboboxGroup key={section.group ?? present(section.items[0]).value} items={section.items}>
          {section.group !== undefined && <ComboboxGroupLabel>{section.group}</ComboboxGroupLabel>}
          <ComboboxCollection>
            {(item: ChoiceItem<T>) => (
              <ComboboxItem key={item.value} value={item}>
                <span className="truncate" style={indentStyle(item.depth)}>
                  {item.label}
                </span>
              </ComboboxItem>
            )}
          </ComboboxCollection>
        </ComboboxGroup>
      )}
    </ComboboxList>
  </ComboboxPopup>
);

const itemProps = {
  itemToStringLabel: (item: ChoiceItem<string>) => item.label,
  itemToStringValue: (item: ChoiceItem<string>) => item.value,
  isItemEqualToValue: (item: ChoiceItem<string>, selected: ChoiceItem<string>) =>
    item.value === selected.value,
  autoHighlight: true,
  openOnInputClick: true,
};

export const ChoicesCombobox = <T extends string>({
  items,
  value,
  onChange,
  placeholder,
  label,
}: {
  items: readonly ChoiceItem<T>[];
  value: readonly T[];
  onChange: (value: T[]) => void;
  placeholder?: string;
  label: string;
}) => {
  const chosen = new Set<string>(value);

  return (
    <Combobox<ChoiceItem<T>, true>
      {...itemProps}
      multiple
      items={sectionsOf(items)}
      value={items.filter((item) => chosen.has(item.value))}
      onValueChange={(next) => {
        onChange(next.map((item) => item.value));
      }}
    >
      <ComboboxChips>
        <ComboboxValue>
          {(selected: ChoiceItem<T>[]) => (
            <>
              {selected.map((item) => (
                <ComboboxChip key={item.value}>{item.label}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                aria-label={label}
                placeholder={selected.length === 0 ? placeholder : undefined}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ChoicePopup<T> />
    </Combobox>
  );
};
