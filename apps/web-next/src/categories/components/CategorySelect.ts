import type { Html } from "effect/ui/html";
import { ChoicePicker } from "@reeve/ui-next/picker";
import { categoryChoices } from "../options.ts";
import type { CategoryChoiceOptions } from "../options.ts";

export interface CategorySelectOptions<M> extends CategoryChoiceOptions {
  readonly value: string | null;
  readonly onPick: (category: string | null) => M;
  readonly key?: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly autofocus?: boolean;
  readonly class?: string;
}

export const CategorySelect = <M>(h: Html.H<M>, options: CategorySelectOptions<M>) =>
  ChoicePicker(h, {
    key: options.key ?? "category",
    props: {
      label: options.label ?? "Category",
      placeholder: options.placeholder ?? "Choose a category",
      items: categoryChoices(options),
      value: options.value,
      disabled: options.disabled === true,
      autofocus: options.autofocus === true,
      class: options.class,
    },
    onEmit: { Picked: ({ value }) => options.onPick(value) },
  });
