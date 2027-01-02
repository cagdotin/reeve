import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Disclosure } from "@reeve/ui/disclosure";
import { Icon } from "@reeve/ui/icon";
import { ArrowUpRight, Info, TriangleAlert } from "@reeve/ui/icons";
import { Kbd, KbdGroup } from "@reeve/ui/kbd";
import { surfaceClass } from "@reeve/ui/surface";
import { KEYS } from "#keys/keys";
import { inApp } from "#routes";
import { APP_PAGES } from "../islands.ts";
import type { INLINE_ISLANDS } from "../islands.ts";
import type { DocNeeds } from "./doc-needs.ts";
import { LINK } from "./doc-views.ts";
import { trackDrawing } from "./track-drawing.ts";

type H = Html.H<never>;

type Content = readonly (string | View.Content<never, DocNeeds>)[];

const TIGHT = "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0";

export const aside = (h: H, tone: "careful" | "note", content: Content) =>
  h.aside
    .class(surfaceClass("inset", "my-6 flex gap-3 bg-band px-4 py-3.5"))
    .children(
      tone === "careful"
        ? Icon(h, TriangleAlert, "mt-1 size-4 shrink-0 text-warning-foreground")
        : Icon(h, Info, "mt-1 size-4 shrink-0 text-muted-foreground"),
      h.div.class(cn("min-w-0 flex-1", TIGHT)).children(content),
    );

export const more = (h: H, title: string, index: number, content: Content) => {
  const panel = h.div.class(cn("pb-5", TIGHT)).children(content);
  return h.div
    .class("border-t [&:has(+:not([data-more]))]:border-b last:border-b")
    .attr("data-more", "")
    .children(
      Disclosure(h, {
        key: `more-${index}`,
        label: title,
        look: "row",
        children: panel,
      }),
    );
};

export const steps = (h: H, content: Content) =>
  h.ol.class("my-8 list-none ps-0 [counter-reset:step]").children(content);

export const step = (h: H, title: string, content: Content) =>
  h.li
    .class(
      "relative ps-11 pb-9 [counter-increment:step] before:absolute before:start-0 before:top-0 before:flex before:size-7 before:items-center before:justify-center before:rounded-full before:bg-secondary before:text-sm before:font-medium before:content-[counter(step)] after:absolute after:start-3.5 after:top-9 after:bottom-2 after:w-px after:bg-border last:pb-0 last:after:hidden max-md:ps-10",
    )
    .children(
      h.h3.class("pt-0.5 text-base font-semibold").children(title),
      h.div.class("[&>*:first-child]:mt-2 [&>*:last-child]:mb-0").children(content),
    );

export const links = (h: H, content: Content) =>
  h.div
    .class(
      "my-5 [&_a]:block [&_a]:text-md [&_a]:text-foreground [&_a]:no-underline [&_a]:after:absolute [&_a]:after:inset-0 [&_li]:relative [&_li]:border-t [&_li]:px-0 [&_li]:py-3.5 [&_li]:text-sm [&_li]:text-muted-foreground [&_li]:hover:bg-row-hover [&_li:last-child]:border-b [&_ul]:my-0 [&_ul]:list-none [&_ul]:space-y-0 [&_ul]:ps-0",
    )
    .children(content);

export const paths = (h: H, content: Content) =>
  h.div.class("my-10 grid gap-4 @2xl:grid-cols-2").children(content);

export const path = (h: H, track: "guides" | "technical", content: Content) =>
  h.section
    .class(
      surfaceClass(
        "card",
        "relative flex flex-col overflow-hidden hover:bg-row-hover has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-ring",
      ),
    )
    .children(
      trackDrawing(h, track),
      h.div
        .class(
          "flex-1 p-5 [&_li]:ps-0 [&>h2]:mt-0 [&>h2]:mb-1 [&>h2_a]:text-foreground [&>h2_a]:no-underline [&>h2_a]:outline-none [&>h2_a]:after:absolute [&>h2_a]:after:inset-0 [&_li_a]:relative [&_li_a]:z-10 [&>p]:mt-1 [&>p]:text-muted-foreground [&>ul]:mb-0 [&>ul]:list-none [&>ul]:space-y-1 [&>ul]:ps-0",
        )
        .children(content),
    );

export const go = (h: H, page: typeof INLINE_ISLANDS.Go.Type.page, content: Content) =>
  h.a
    .class(LINK)
    .attr("href", inApp(APP_PAGES[page]))
    .children(content, Icon(h, ArrowUpRight, "ms-0.5 inline size-3.5 opacity-60"));

export const key = (h: H, name: typeof INLINE_ISLANDS.Key.Type.name) =>
  KbdGroup(h).children(
    KEYS[name].shown.map((shown) => Kbd(h, "align-middle").key(shown).children(shown)),
  );
