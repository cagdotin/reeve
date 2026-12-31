import { cn } from "./cn.ts";

const LOOKS = {
  card: "rounded-xl border bg-card",
  inset: "rounded-lg border",
  placeholder: "rounded-lg border border-dashed",
  control:
    "rounded-lg border border-input bg-popover shadow-xs/5 not-dark:bg-clip-padding dark:bg-input/32",
};

export const surfaceClass = (look: keyof typeof LOOKS, className?: string) =>
  cn(LOOKS[look], className);

export const PRESSABLE_CARD =
  "outline-none hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring";
