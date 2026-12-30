import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Gauge, Layers, Sparkle, Target } from "@reeve/ui-next/icons";
import { assetUrl, FOREST, PARCHMENT, SAGE } from "../../brand/assets.ts";

export const BrandHero = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "relative my-8 flex items-center border gap-8 overflow-hidden rounded-2xl p-12 max-md:flex-col max-md:items-start max-md:gap-5 max-md:p-7",
    )
    .style({ backgroundColor: FOREST, color: PARCHMENT })
    .children(
      h.svg
        .class("pointer-events-none absolute inset-y-0 right-0 h-full w-1/2")
        .attrs({
          "aria-hidden": "true",
          viewBox: "0 0 400 300",
          preserveAspectRatio: "none",
          fill: "none",
          stroke: SAGE,
          "stroke-opacity": "0.2",
          "stroke-width": "1",
        })
        .children(
          h.path.attr("d", "M400 0C260 60 140 170 90 300"),
          h.path.attr("d", "M400 80C300 130 220 210 190 300"),
        ),
      h.img.class("size-32 max-md:size-20").attrs({ src: assetUrl("svg/icon-light.svg"), alt: "" }),
      h.div.children(
        h.img
          .class("h-13 w-auto max-md:h-9")
          .attrs({ src: assetUrl("svg/wordmark-parchment.svg"), alt: "reeve" }),
        h.p
          .class("mt-4 text-sm font-medium tracking-[0.22em] uppercase opacity-85 max-md:text-xs")
          .children("Your financial steward"),
      ),
    );

const SECTIONS = [
  { label: "At a glance", hash: "at-a-glance" },
  { label: "Logo", hash: "logo" },
  { label: "App icon", hash: "app-icon" },
  { label: "Color", hash: "color" },
  { label: "Typography", hash: "typography" },
  { label: "Best practices", hash: "best-practices" },
  { label: "In use", hash: "in-use" },
  { label: "Brand kit", hash: "brand-kit" },
];

export const BrandNav = <M>(h: Html.H<M>) =>
  h.nav
    .class(
      "sticky top-(--sticky-top) z-10 -mx-2 flex flex-wrap gap-1 bg-background px-2 py-2 max-md:static",
    )
    .attr("aria-label", "On this page")
    .children(
      SECTIONS.map(({ hash, label }) =>
        ButtonLink(h, `#${hash}`, {
          variant: "ghost",
          class: "font-normal text-muted-foreground hover:text-foreground",
        })
          .key(hash)
          .children(label),
      ),
    );

const GLANCE = [
  {
    icon: Layers,
    title: "Meaning",
    text: "A financial steward: organizing, tracking and managing your money.",
  },
  {
    icon: Target,
    title: "Personality",
    text: "Trustworthy, structured, intelligent, calm.",
  },
  {
    icon: Sparkle,
    title: "Use case",
    text: "Receipts, invoices, budgeting, investments and agent-driven finance.",
  },
  {
    icon: Gauge,
    title: "Visual style",
    text: "Minimal and modern, with a subtle ledger-inspired structure.",
  },
];

export const BrandGlance = <M>(h: Html.H<M>) =>
  h.dl.class("my-6 grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-md:grid-cols-1").children(
    GLANCE.map(({ icon, text, title }) =>
      h.div
        .key(title)
        .class("rounded-xl border bg-card p-5")
        .children(
          h.dt
            .class("flex items-center gap-2 font-medium [&>svg]:size-4 [&>svg]:text-(--ink)")
            .children(Icon(h, icon), title),
          h.dd.class("mt-2 text-[13px] text-muted-foreground").children(text),
        ),
    ),
  );
