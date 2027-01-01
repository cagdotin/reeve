import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

interface PaneSectionOptions<C, A> {
  readonly title?: string;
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
      options.title === undefined
        ? null
        : h.div
            .class("flex min-h-8 items-center justify-between gap-2")
            .children(
              h.h3
                .class("text-xs font-medium tracking-wide text-muted-foreground uppercase")
                .attr("data-slot", "caps")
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

export const PaneField = <M, R = never>(h: Html.H<M>, label: string, control: View.Content<M, R>) =>
  h.div
    .class("grid min-w-0 gap-1.5")
    .children(
      h.span
        .class("text-xs font-medium text-muted-foreground")
        .attr("aria-hidden", "true")
        .children(label),
      control,
    );

interface PaneFact<M> {
  readonly term: string;
  readonly value: View.Content<M>;
}

export const PaneFacts = <M>(h: Html.H<M>, facts: readonly PaneFact<M>[]) =>
  h.dl
    .class("grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm")
    .children(
      facts.map(({ term, value }) =>
        h.div
          .key(term)
          .class("contents")
          .children(
            h.dt.class("text-muted-foreground").children(term),
            h.dd.class("min-w-0 break-words").children(value),
          ),
      ),
    );

export const Ident = <M>(h: Html.H<M>, id: string) =>
  h.span.class("font-mono text-xs break-all select-all").children(id);
