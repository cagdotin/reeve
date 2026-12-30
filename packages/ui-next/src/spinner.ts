import type { Html } from "effect/ui/html";
import { LoaderCircle } from "lucide";
import { cn } from "./cn.ts";
import { Icon } from "./icon.ts";

export const Spinner = <M>(h: Html.H<M>, className?: string) =>
  Icon(h, LoaderCircle, cn("animate-spin", className)).attrs({
    "aria-hidden": undefined,
    "aria-label": "Loading",
    role: "status",
  });
