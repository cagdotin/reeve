import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export interface PaneSectionOptions<C, A> {
  readonly title: string;
  readonly action?: A;
  readonly children: C;
}

export const PaneSection = <M, C extends View.Children<M>, R = never>(
  h: Html.H<M>,
  options: PaneSectionOptions<C, View.Content<M, R>>,
) =>
  h.section
    .class("grid gap-3 border-t pt-4 first:border-t-0 first:pt-0")
    .attr("aria-label", options.title)
    .children(
      h.div
        .class("flex min-h-8 items-center justify-between gap-2")
        .children(
          h.h3
            .class("text-xs font-medium tracking-wide text-muted-foreground uppercase")
            .children(options.title),
          options.action ?? null,
        ),
      ...options.children,
    );

export const PaneActions = <M, C extends View.Children<M>, S extends View.Children<M> = []>(
  h: Html.H<M>,
  { children, start }: { readonly start?: S; readonly children: C },
) =>
  h.div
    .class("flex items-center gap-1")
    .children(
      ...(start ?? []),
      h.div.class("ms-auto flex flex-wrap items-center justify-end gap-2").children(...children),
    );
