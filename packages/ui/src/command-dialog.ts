import { constUndefined } from "effect/Function";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog as KitDialog } from "effect/ui/kit";

interface CommandDialogOptions<M, R> {
  readonly key: string;
  readonly open: boolean;
  readonly label: string;
  readonly onClose: (byEscape: boolean) => M;
  readonly content: View.Content<M, R>;
}

export const CommandDialog = <M, R = never>(h: Html.H<M>, options: CommandDialogOptions<M, R>) =>
  KitDialog(h, {
    key: options.key,
    props: { open: options.open },
    onEmit: {
      RequestedOpen: constUndefined,
      RequestedClose: ({ reason }) => options.onClose(reason === "escape-key"),
      Settled: constUndefined,
    },
    view: (dialog) =>
      h.div
        .class("contents")
        .children(
          dialog
            .portal(h.div.class("text-sm"))
            ?.children(
              dialog.backdrop(
                h.div.class(
                  "fixed-window z-50 bg-black/32 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
                ),
              ),
              dialog
                .viewport(
                  h.div.class(
                    "fixed-window z-50 flex flex-col items-center px-4 py-[max(--spacing(4),calc(var(--window-height)*0.04))] sm:py-[calc(var(--window-height)*0.1)]",
                  ),
                )
                .children(
                  dialog
                    .popup(
                      h.div.class(
                        "w-full min-w-0 max-w-xl origin-top overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-popup outline-none transition-[scale,opacity] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0 motion-reduce:transition-none",
                      ),
                    )
                    .attr("aria-label", options.label)
                    .children(options.content),
                ),
            ),
        ),
  });
