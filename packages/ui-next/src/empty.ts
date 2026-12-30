import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";
import { Icon } from "./icon.ts";
import type { IconData } from "./icon.ts";

const MEDIA =
  "flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0 relative flex size-9 shrink-0 items-center justify-center rounded-md border bg-card not-dark:bg-clip-padding text-foreground shadow-sm/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)] [&_svg:not([class*='size-'])]:size-4.5";

const TILTED = "pointer-events-none absolute bottom-px scale-84 shadow-none";

export interface EmptyOptions<M, C> {
  readonly icon?: IconData;
  readonly title: string;
  readonly description?: string | View.Content<M>;
  readonly class?: string;
  readonly children?: C;
}

export const Empty = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: EmptyOptions<M, C>,
) =>
  h.div
    .class(
      cn(
        "flex min-w-0 flex-1 flex-col items-center justify-center gap-6 text-balance px-6 py-12 text-center md:py-20",
        options.class,
      ),
    )
    .attr("data-slot", "empty")
    .children(
      h.div
        .class("flex max-w-sm flex-col items-center text-center")
        .children(
          options.icon === undefined
            ? null
            : h.div
                .class("relative mb-6")
                .children(
                  h.div
                    .class(cn(MEDIA, TILTED, "origin-bottom-left -translate-x-0.5 -rotate-10"))
                    .attr("aria-hidden", "true"),
                  h.div
                    .class(cn(MEDIA, TILTED, "origin-bottom-right translate-x-0.5 rotate-10"))
                    .attr("aria-hidden", "true"),
                  h.div.class(MEDIA).children(Icon(h, options.icon)),
                ),
          h.div
            .class("font-bold font-heading text-xl")
            .attr("data-slot", "empty-title")
            .children(options.title),
          options.description === undefined
            ? null
            : h.div
                .class(
                  "text-muted-foreground text-sm [&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4 [[data-slot=empty-title]+&]:mt-1",
                )
                .children(options.description),
        ),
      options.children === undefined
        ? null
        : h.div
            .class("flex w-full min-w-0 max-w-sm flex-col items-center gap-4 text-balance text-sm")
            .children(options.children),
    );
