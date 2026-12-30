import type { Html } from "effect/ui/html";
import { Label } from "@reeve/ui-next/field";
import { Switch } from "@reeve/ui-next/switch";

export interface SwitchRowOptions<M> {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly onToggle: (checked: boolean) => M;
}

export const SwitchRow = <M>(h: Html.H<M>, options: SwitchRowOptions<M>) =>
  h.div
    .class("flex items-start justify-between gap-4")
    .children(
      h.div
        .class("grid gap-1")
        .children(
          Label(h).attr("for", options.id).children(options.label),
          h.p.class("text-xs text-muted-foreground").children(options.hint),
        ),
      Switch(h, { id: options.id, checked: options.checked, onToggle: options.onToggle }),
    );

export interface FollowImportsOptions<M> {
  readonly id: string;
  readonly name: string;
  readonly checked: boolean;
  readonly onToggle: (checked: boolean) => M;
}

export const FollowImports = <M>(h: Html.H<M>, { name, ...options }: FollowImportsOptions<M>) => {
  const whom = name === "" ? "it" : name;

  return SwitchRow(h, {
    ...options,
    label: `Send later imports to ${whom}`,
    hint: `Lines from the bank or a file that came in under the old names land on ${whom} too, through a rename rule.`,
  });
};
