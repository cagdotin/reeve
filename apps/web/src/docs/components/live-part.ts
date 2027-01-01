import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { surfaceClass } from "@reeve/ui/surface";

interface LiveOptions<M, R> {
  readonly title: string;
  readonly book: string;
  readonly children: View.Content<M, R>;
}

export const LivePart = <M, R>(h: Html.H<M>, { book, children, title }: LiveOptions<M, R>) =>
  h.section
    .class(surfaceClass("card", "my-6 overflow-hidden text-sm leading-normal"))
    .attrs({ "aria-label": title, "data-slot": "live-part" })
    .children(
      h.div
        .class("flex items-center justify-between gap-4 border-b bg-band px-4 py-2.5")
        .children(
          h.span.class("font-medium").children(title),
          h.span
            .class("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground")
            .children(
              h.span.class("size-1.5 shrink-0 rounded-full bg-sync-live"),
              h.span.class("truncate").children(book),
            ),
        ),
      h.div.class("p-4").children(children),
    );
