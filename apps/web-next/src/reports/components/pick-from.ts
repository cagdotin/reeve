import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { ChoiceSelect } from "@reeve/ui-next/select";

export const pickFrom = <M, V extends string>(
  h: Html.H<M>,
  options: {
    readonly key?: string;
    readonly label: string;
    readonly items: readonly { readonly value: V; readonly label: string }[];
    readonly value: string;
    readonly class?: string;
    readonly onPick: (value: V) => M | undefined;
  },
) => {
  const { items, key, label, onPick, value } = options;

  return ChoiceSelect(h, {
    key: key ?? label,
    props: { label, class: cn("w-auto min-w-28", options.class), items, value },
    onEmit: {
      Picked: (event) => {
        const picked = items.find((item) => item.value === event.value);

        return picked === undefined ? undefined : onPick(picked.value);
      },
    },
  });
};
