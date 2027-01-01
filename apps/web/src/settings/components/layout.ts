import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export const Groups = <M, C extends View.Children<M>>(h: Html.H<M>, groups: C) =>
  h.div.class("flex flex-col divide-y pb-5").children(groups);

export const Group = <M, C extends View.Children<M>>(h: Html.H<M>, label: string, children: C) =>
  h.section
    .key(label)
    .children(
      h.div
        .class(
          "grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-8 px-(--page-gutter) pt-2 pb-9 max-md:pt-4 max-md:pb-6 lg:grid-cols-[10rem_minmax(0,1fr)]",
        )
        .children(
          h.h2.class("text-md text-muted-foreground lg:pt-4").children(label),
          h.div.children(children),
        ),
    );

export interface RowOptions<M, R> {
  readonly label: string;
  readonly hint?: string | null;
  readonly control: View.Content<M, R> | null;
}

export const Row = <M, R>(h: Html.H<M>, { control, hint, label }: RowOptions<M, R>) =>
  h.div
    .key(label)
    .class("flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-6")
    .children(
      h.div
        .class("min-w-0 flex-1")
        .children(
          h.div.class("text-sm font-medium").children(label),
          hint === undefined || hint === null
            ? null
            : h.div.class("text-xs text-muted-foreground").children(hint),
        ),
      h.div.class("flex w-full sm:w-64 sm:justify-end").children(control),
    );
