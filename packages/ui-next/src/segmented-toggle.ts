import type { Html } from "effect/ui/html";
import { ToggleGroup } from "effect/ui/kit";
import type { Choice } from "./choice.ts";
import { Segments } from "./segments.ts";

export interface SegmentedToggleOptions<M> {
  readonly key: string;
  readonly label: string;
  readonly items: readonly Choice[];
  readonly value: string;
  readonly onPick: (value: string) => M;
}

export const SegmentedToggle = <M>(h: Html.H<M>, options: SegmentedToggleOptions<M>) => {
  const { items, value } = options;

  return ToggleGroup(h, {
    key: options.key,
    props: { value: [value], items: items.map((item) => ({ value: item.value })) },
    onEmit: {
      Toggled: ({ value: [picked] }) => (picked === undefined ? undefined : options.onPick(picked)),
    },
    view: (group) =>
      group
        .root(
          Segments(h, {
            name: options.key,
            items: items.map((item) => ({ key: item.value, label: item.label })),
            active: items.findIndex((item) => item.value === value),
            item: ({ key, label }, look) =>
              group
                .item({
                  element: h.button
                    .key(key)
                    .class(look.class)
                    .attrs({ type: "button", "data-segment": "" }),
                  value: key,
                })
                .children(label),
          }),
        )
        .attr("aria-label", options.label),
  });
};
