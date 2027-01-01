import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Tag } from "@reeve/ui/icons";
import { ChoicePicker } from "@reeve/ui/picker";
import { categoryChoices } from "../options.ts";
import type { CategoryChoiceOptions } from "../options.ts";

interface InheritedCategory {
  readonly name: string | null;
  readonly from: string;
}

interface CategorySelectOptions<M> extends CategoryChoiceOptions {
  readonly value: string | null;
  readonly onPick: (category: string | null) => M;
  readonly key?: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly autofocus?: boolean;
  readonly class?: string;
  readonly inherited?: InheritedCategory;
}

const lookOf = <M>({ class: className, inherited, placeholder }: CategorySelectOptions<M>) =>
  inherited === undefined
    ? { placeholder: placeholder ?? "Choose a category", class: className }
    : {
        cell: true,
        icon: Tag,
        placeholder: inherited.name ?? placeholder ?? "Choose a category",
        none: inherited.from,
        class: cn(
          "text-xs",
          inherited.name === null && "placeholder:text-warning-foreground",
          className,
        ),
      };

export const CategorySelect = <M>(h: Html.H<M>, options: CategorySelectOptions<M>) =>
  ChoicePicker(h, {
    key: options.key ?? "category",
    props: {
      label: options.label ?? "Category",
      items: categoryChoices(options),
      value: options.value,
      disabled: options.disabled === true,
      autofocus: options.autofocus === true,
      ...lookOf(options),
    },
    onEmit: { Picked: ({ value }) => options.onPick(value) },
  });
