import type { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui/icon";
import { ArrowLeft, ChevronRight } from "@reeve/ui/icons";
import type { DocEntry } from "../doc-list.ts";

const STEP =
  "flex min-w-0 items-center gap-1.5 text-muted-foreground underline-offset-4 hover:underline";

export const docFoot = <M>(
  h: Html.H<M>,
  previous: DocEntry | undefined,
  next: DocEntry | undefined,
) =>
  h.nav
    .class("mt-14 flex items-center justify-between gap-6 border-t pt-5 text-sm")
    .attr("aria-label", "Previous and next")
    .children(
      previous === undefined
        ? h.span.children("")
        : h.a
            .class(STEP)
            .attrs({ href: previous.path, rel: "prev" })
            .children(
              Icon(h, ArrowLeft, "size-3.5 shrink-0"),
              h.span.class("truncate").children(previous.title),
            ),
      next === undefined
        ? null
        : h.a
            .class(STEP)
            .attrs({ href: next.path, rel: "next" })
            .children(
              h.span.class("truncate").children(next.title),
              Icon(h, ChevronRight, "size-3.5 shrink-0"),
            ),
    );
