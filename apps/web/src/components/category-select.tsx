import type { CategoryGroup } from "@reeve/contract";
import { ChoicePicker } from "@/components/picker";
import { categoryOptions } from "@/lib/categories";

export const TO_BUDGET = "to-budget";

export const CategorySelect = ({
  groups,
  value,
  onChange,
  toBudget = false,
  income = false,
  exclude,
  placeholder = "Choose a category",
  label = "Category",
  className,
}: {
  groups: readonly CategoryGroup[];
  value: string | null;
  onChange: (value: string | null) => void;
  toBudget?: boolean;
  income?: boolean;
  exclude?: string;
  placeholder?: string;
  label?: string;
  className?: string;
}) => {
  const options = categoryOptions(groups.filter((group) => income || !group.isIncome)).filter(
    (option) => option.value !== exclude,
  );

  const items = [...(toBudget ? [{ value: TO_BUDGET, label: "To Budget" }] : []), ...options];

  return (
    <ChoicePicker
      label={label}
      items={items}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      {...(className === undefined ? {} : { className })}
    />
  );
};
