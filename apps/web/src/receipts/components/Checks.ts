import type { Receipt } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { CircleAlert, CircleCheck } from "@reeve/ui/icons";
import { checksOf } from "../progress.ts";
import type { Check } from "../progress.ts";

const CheckItem = <M>(h: Html.H<M>, { id, label, passed, title }: Check) =>
  h.li
    .key(id)
    .class(cn("flex items-center gap-1.5", passed && "text-muted-foreground"))
    .attr("title", title)
    .children(
      h.span
        .attrs({ role: "img", "aria-label": passed ? "Passed" : "Open" })
        .children(
          Icon(
            h,
            passed ? CircleCheck : CircleAlert,
            cn("size-3.5", passed ? "text-success" : "text-warning"),
          ),
        ),
      label,
    );

export const Checks = <M>(h: Html.H<M>, receipt: Receipt) => {
  const checks = checksOf(receipt);
  return checks.length === 0
    ? null
    : h.ul
        .class("flex flex-wrap gap-x-4 gap-y-1 border-b px-3 py-2 text-sm")
        .attr("aria-label", "Checks")
        .children(checks.map((each) => CheckItem(h, each)));
};
