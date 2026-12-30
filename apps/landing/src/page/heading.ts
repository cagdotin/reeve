import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";

const SECTION = "mx-auto w-full max-w-[1328px] px-4 sm:px-8";

const TITLE =
  "text-balance font-bold font-heading text-4xl leading-[1.04] tracking-[-0.045em] sm:text-[3.5rem]";

export const Section = <M>(h: Html.H<M>, className?: string) =>
  h.section.class(cn(SECTION, className));

export const Titles = <M>(h: Html.H<M>, eyebrow: string, title: string) => [
  h.p
    .class("inline-flex w-fit rounded-full bg-muted px-3 py-1 font-medium text-foreground text-sm")
    .children(eyebrow),
  h.h2.class("mt-5", TITLE).children(title),
];

export interface HeadingCopy<M> {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly aside?: View.Content<M> | null;
}

export const SplitHeading = <M>(
  h: Html.H<M>,
  { aside = null, description, eyebrow, title }: HeadingCopy<M>,
) =>
  h.header
    .class("flex flex-col gap-4 md:flex-row md:items-end md:justify-between")
    .children(
      h.div.class("max-w-xl").children(Titles(h, eyebrow, title)),
      h.p
        .class("max-w-sm text-pretty text-muted-foreground text-sm leading-relaxed md:text-end")
        .children(description, aside),
    );
