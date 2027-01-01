import { constUndefined } from "effect/Function";
import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { AlertDialog as KitAlertDialog, Dialog as KitDialog } from "effect/ui/kit";
import { X } from "lucide";
import { Button } from "./button.ts";
import { cn } from "./cn.ts";
import { ReturnFocus } from "./return-focus.ts";
import { Icon } from "./icon.ts";
import { ScrollArea } from "./scroll-area.ts";

const BACKDROP =
  "fixed-window z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute";

const VIEWPORT =
  "fixed-window z-50 grid grid-rows-[1fr_auto_3fr] justify-items-center p-4 max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12";

const POPUP =
  "relative row-start-2 flex max-h-full min-h-0 w-full min-w-0 max-w-lg origin-center flex-col rounded-2xl border bg-card not-dark:bg-clip-padding text-popover-foreground opacity-[calc(1-var(--nested-dialogs))] shadow-popup outline-none transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-opacity sm:scale-[calc(1-0.1*var(--nested-dialogs))] motion-safe:sm:data-ending-style:scale-98 motion-safe:sm:data-starting-style:scale-98 dark:before:shadow-[0_-1px_--theme(--color-white/6%)] max-sm:max-w-none max-sm:origin-bottom max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 motion-safe:max-sm:data-ending-style:translate-y-4 motion-safe:max-sm:data-starting-style:translate-y-4 max-sm:before:hidden max-sm:before:rounded-none";

const HEADER = "flex flex-col gap-2 p-6 max-sm:pb-4";

const TITLE = "font-bold font-heading text-xl leading-none";

const DESCRIPTION = "text-muted-foreground text-sm";

const FOOTER =
  "flex flex-col-reverse gap-2 border-t bg-muted/72 px-6 py-4 sm:flex-row sm:justify-end sm:rounded-b-[calc(var(--radius-2xl)-1px)]";

type DialogParts = Component.Headless.Parts<typeof KitDialog>;

interface FrameOptions<M> {
  readonly key: string;
  readonly open: boolean;
  readonly slot: string;
  readonly viewport?: string;
  readonly popup: string;
  readonly onClose: M;
}

const Frame = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { key, onClose, open, popup, slot, viewport = VIEWPORT }: FrameOptions<M>,
  children: (dialog: DialogParts) => C,
) =>
  KitDialog(h, {
    key,
    props: { open },
    onEmit: {
      RequestedOpen: constUndefined,
      RequestedClose: () => onClose,
      Settled: constUndefined,
    },
    view: (dialog) =>
      h.div
        .class("contents")
        .onMount(ReturnFocus({ open }))
        .children(
          dialog.portal(h.div.class("text-sm"))?.children(
            dialog.backdrop(h.div.class(BACKDROP)),
            dialog.viewport(h.div.class(viewport)).children(
              dialog
                .popup(h.div.class(popup))
                .attr("data-slot", slot)
                .children(
                  ...children(dialog),
                  dialog
                    .close(
                      Button(h, { variant: "ghost", size: "icon", class: "absolute end-2 top-2" }),
                    )
                    .attr("aria-label", "Close")
                    .children(Icon(h, X)),
                ),
            ),
          ),
        ),
  });

const Leave = <M>(h: Html.H<M>, label: string | null | undefined, onClose: M) =>
  label === null
    ? null
    : Button(h, { variant: "ghost" })
        .on("click", onClose)
        .children(label ?? "Cancel");

interface DialogOptions<M, C extends View.Children<M>, F extends View.Children<M>> {
  readonly key: string;
  readonly open: boolean;
  readonly title: string;
  readonly description?: string | View.Content<M> | undefined;
  readonly class?: string;
  readonly panelClass?: string;
  readonly onClose: M;
  readonly onSubmit?: M;
  readonly bar?: View.Content<M>;
  readonly panelKey?: string;
  readonly children?: C;
  readonly footer?: F;
  readonly leave?: string | null;
}

export const Dialog = <M, C extends View.Children<M> = [], F extends View.Children<M> = []>(
  h: Html.H<M>,
  options: DialogOptions<M, C, F>,
) =>
  Frame(h, { ...options, popup: cn(POPUP, options.class), slot: "dialog-popup" }, (dialog) => [
    (options.onSubmit === undefined
      ? h.div.class("contents")
      : h.form.class("contents").on("submit", options.onSubmit)
    ).children(
      h.div
        .class(cn(HEADER, options.children !== undefined && "pb-3"))
        .children(
          dialog.title(h.h2.class(TITLE)).children(options.title),
          options.description === undefined
            ? null
            : dialog.description(h.p.class(DESCRIPTION)).children(options.description),
        ),
      options.bar ?? null,
      options.children === undefined
        ? null
        : ScrollArea(h, { class: "h-auto", contain: true, fade: true })
            .key(options.panelKey ?? "panel")
            .children(
              h.div
                .class(cn("p-6 pt-1", options.panelClass))
                .attr("data-slot", "dialog-panel")
                .children(options.children),
            ),
      options.footer === undefined && options.leave === undefined
        ? null
        : h.div
            .class(FOOTER)
            .attr("data-slot", "dialog-footer")
            .children(Leave(h, options.leave, options.onClose), ...(options.footer ?? [])),
    ),
  ]);

interface AlertDialogOptions<M, F extends View.Children<M>, C extends View.Children<M> = []> {
  readonly key: string;
  readonly open: boolean;
  readonly title: string;
  readonly description: string | readonly string[];
  readonly onClose: M;
  readonly children?: C;
  readonly footer: F;
  readonly leave?: string | null;
}

export const AlertDialog = <M, F extends View.Children<M>, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: AlertDialogOptions<M, F, C>,
) =>
  KitAlertDialog(h, {
    key: options.key,
    props: { open: options.open },
    onEmit: {
      RequestedOpen: constUndefined,
      RequestedClose: () => options.onClose,
      Settled: constUndefined,
    },
    view: (alert) =>
      h.div
        .class("contents")
        .onMount(ReturnFocus({ open: options.open }))
        .children(
          alert.portal(h.div.class("text-sm"))?.children(
            alert.backdrop(h.div.class(BACKDROP)),
            alert.viewport(h.div.class(VIEWPORT)).children(
              alert
                .popup(h.div.class(POPUP))
                .attr("data-slot", "alert-dialog-popup")
                .children(
                  h.div
                    .class(cn(HEADER, "text-center sm:text-left"))
                    .children(
                      alert.title(h.h2.class(TITLE)).children(options.title),
                      alert
                        .description(h.p.class(cn(DESCRIPTION, "flex flex-col gap-2")))
                        .children(
                          [options.description]
                            .flat()
                            .map((paragraph) => h.span.key(paragraph).children(paragraph)),
                        ),
                    ),
                  ...(options.children ?? []),
                  h.div
                    .class(FOOTER)
                    .children(Leave(h, options.leave, options.onClose), ...options.footer),
                ),
            ),
          ),
        ),
  });

interface SheetOptions<M, C extends View.Children<M>, F extends View.Children<M>> {
  readonly key: string;
  readonly open: boolean;
  readonly title: string;
  readonly description?: string | undefined;
  readonly class?: string;
  readonly onClose: M;
  readonly children: C;
  readonly footer?: F;
}

export const BottomSheet = <M, C extends View.Children<M>, F extends View.Children<M> = []>(
  h: Html.H<M>,
  options: SheetOptions<M, C, F>,
) =>
  Frame(
    h,
    {
      ...options,
      viewport: "fixed-window z-50 grid grid-rows-[1fr_auto] pt-12",
      popup: cn(
        "relative row-start-2 flex max-h-[calc(var(--window-height)-3rem)] min-h-0 w-full min-w-0 flex-col rounded-t-2xl border-t bg-card not-dark:bg-clip-padding pb-[var(--window-safe-bottom)] text-popover-foreground shadow-popup transition-[opacity,translate] duration-200 ease-in-out will-change-transform data-ending-style:translate-y-8 data-starting-style:translate-y-8 data-ending-style:opacity-0 data-starting-style:opacity-0",
        options.class,
      ),
      slot: "sheet-popup",
    },
    (sheet) => [
      h.span
        .class("mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-border")
        .attr("aria-hidden", "true"),
      h.div
        .class("flex flex-col gap-1 px-4 pt-2 pb-3 max-sm:pb-4")
        .children(
          sheet.title(h.h2.class("pe-8 font-bold font-heading text-lg")).children(options.title),
          options.description === undefined
            ? null
            : sheet.description(h.p.class(DESCRIPTION)).children(options.description),
        ),
      ScrollArea(h, { class: "h-auto", contain: true, fade: true }).children(
        h.div.class("px-4 pt-1 pb-4").children(options.children),
      ),
      options.footer === undefined
        ? null
        : h.div.class("flex shrink-0 gap-2 border-t px-4 py-3").children(options.footer),
    ],
  );

interface BarDialogOptions<M, R> {
  readonly key: string;
  readonly title: string;
  readonly class?: string;
  readonly onClose: M;
  readonly actions: View.Content<M, R>;
  readonly content: View.Content<M, R>;
}

export const BarDialog = <M, R>(h: Html.H<M>, options: BarDialogOptions<M, R>) =>
  Frame(
    h,
    { ...options, open: true, popup: cn(POPUP, options.class), slot: "dialog-popup" },
    (dialog) => [
      h.div
        .class("flex items-center gap-2 border-b px-4 py-2 pe-12")
        .children(
          dialog
            .title(h.h2.class("flex-1 truncate font-bold font-heading text-sm leading-none"))
            .children(options.title),
          options.actions,
        ),
      options.content,
    ],
  );
