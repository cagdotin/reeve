import { cn } from "@reeve/ui/cn";
import { ChoiceSelect } from "@reeve/ui/select";

export const pickFrom: typeof ChoiceSelect = (h, { class: className, ...options }) =>
  ChoiceSelect(h, {
    ...options,
    key: options.key ?? options.label ?? "pick",
    class: cn("w-auto min-w-28", className),
  });
