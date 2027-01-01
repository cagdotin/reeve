import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";

const FRAME =
  "relative h-40 overflow-hidden border-b bg-band select-none [mask-image:linear-gradient(black_70%,transparent)]";

const MONTH = [
  { name: "Groceries", left: "184.20", filled: "w-3/5" },
  { name: "Rent", left: "0.00", filled: "w-full" },
  { name: "Travel", left: "640.00", filled: "w-1/5" },
];

const SIDES = [
  { account: "Checking", amount: "-42.00" },
  { account: "Groceries", amount: "+42.00" },
];

const sheet = surfaceClass("card", "mx-auto mt-6 w-72 max-w-[calc(100%-2rem)] shadow-popup");

const budget = <M>(h: Html.H<M>) =>
  h.div.class(sheet).children(
    MONTH.map(({ filled, left, name }) =>
      h.div
        .key(name)
        .class("border-b px-4 py-2.5 last:border-b-0")
        .children(
          h.div
            .class("flex justify-between text-xs")
            .children(
              h.span.children(name),
              h.span.class("tabular-nums text-muted-foreground").children(left),
            ),
          h.div
            .class("mt-1.5 h-1 overflow-hidden rounded-full bg-muted")
            .children(h.div.class(cn("h-full rounded-full bg-(--chart-2)", filled))),
        ),
    ),
  );

const postings = <M>(h: Html.H<M>) =>
  h.div.class(cn(sheet, "font-mono text-xs")).children(
    SIDES.map(({ account, amount }) =>
      h.div
        .key(account)
        .class("flex justify-between border-b px-4 py-3")
        .children(h.span.children(account), h.span.class("tabular-nums").children(amount)),
    ),
    h.div
      .class("flex justify-between px-4 py-3 text-muted-foreground")
      .children(h.span.children("sum"), h.span.class("tabular-nums").children("0.00")),
  );

export const trackDrawing = <M>(h: Html.H<M>, track: "guides" | "technical") =>
  h.div
    .class(FRAME)
    .attr("aria-hidden", "true")
    .children(track === "guides" ? budget(h) : postings(h));
