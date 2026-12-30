import type { Book } from "@reeve/contract";
import type { DiscoveredSchedule } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, X } from "@reeve/ui-next/icons";
import { money } from "#books/format";
import { foundKey } from "../schedules.ts";

export interface FoundDialogOptions<M> {
  readonly book: Book;
  readonly open: boolean;
  readonly found: readonly DiscoveredSchedule[];
  readonly hidden: number;
  readonly onClose: M;
  readonly onPick: (found: DiscoveredSchedule) => M;
  readonly onHide: (found: DiscoveredSchedule) => M;
  readonly onRestore: M;
}

const FoundRow = <M>(
  h: Html.H<M>,
  each: DiscoveredSchedule,
  { book, onHide, onPick }: FoundDialogOptions<M>,
) => {
  const amount = money(book, Math.abs(each.amount));

  return h.div
    .key(foundKey(each))
    .class("flex items-center hover:bg-muted/40")
    .children(
      h.button
        .class(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2 text-left text-[13px]",
        )
        .attrs({
          type: "button",
          "aria-label": `Make a schedule for ${each.payee ?? "no payee"}, ${amount}`,
        })
        .on("click", onPick(each))
        .children(
          Icon(h, Plus, "size-3.5 shrink-0 text-muted-foreground"),
          h.span.class("min-w-0 flex-1 truncate").children(each.payee ?? "No payee"),
          h.span.class("w-32 truncate text-muted-foreground max-md:hidden").children(each.account),
          h.span
            .class("w-48 truncate text-muted-foreground max-md:hidden")
            .children(each.description),
          h.span
            .class("w-24 text-right tabular-nums")
            .children(`${each.amount > 0 ? "+" : ""}${amount}`),
        ),
      Button(h, { size: "icon-xs", variant: "ghost", class: "me-2 text-muted-foreground" })
        .attrs({
          "aria-label": `Hide ${each.payee ?? "no payee"}`,
          title: "Not a schedule. Hides it on this computer.",
        })
        .on("click", onHide(each))
        .children(Icon(h, X)),
    );
};

export const FoundDialog = <M>(h: Html.H<M>, options: FoundDialogOptions<M>) => {
  const { found, hidden, onClose, onRestore, open } = options;

  return Dialog(h, {
    key: "found",
    open,
    class: "max-w-2xl",
    title: "Found in your history",
    description: "Transactions that repeat, with no schedule yet. Pick one to make it a schedule.",
    onClose,
    children: [
      found.length === 0
        ? h.p
            .class("py-6 text-center text-[13px] text-muted-foreground")
            .children("Nothing new repeats.")
        : h.div
            .class("divide-y rounded-lg border")
            .children(found.map((each) => FoundRow(h, each, options))),
    ],
    footer: [
      hidden === 0
        ? null
        : Button(h, { variant: "ghost" }).on("click", onRestore).children(`Show ${hidden} hidden`),
      Button(h, { variant: "ghost" }).on("click", onClose).children("Close"),
    ],
  });
};
