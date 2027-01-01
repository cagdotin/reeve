import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";

interface SectionTitleOptions<M> {
  readonly title: string | View.Content<M>;
  readonly subtitle: string;
  readonly object?: View.Content<M>;
}

export const SectionTitle = <M>(
  h: Html.H<M>,
  { object, subtitle, title }: SectionTitleOptions<M>,
) =>
  h.div
    .class("relative overflow-hidden border-b px-(--page-gutter) pt-7 pb-5 max-md:pt-4 max-md:pb-4")
    .children(
      h.div
        .class(cn(object !== undefined && "pe-56 max-md:pe-24"))
        .children(
          h.div.class("text-xl font-semibold tracking-tight").children(title),
          h.div
            .class("mt-0.5 text-md text-muted-foreground max-md:text-sm md:truncate")
            .children(subtitle),
        ),
      object === undefined
        ? null
        : h.span
            .class("absolute inset-y-0 right-0 w-52 max-md:w-24")
            .attr("data-slot", "section-object")
            .children(object),
    );
