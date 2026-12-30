import type { Html } from "effect/ui/html";
import { DOWNLOAD, REPO, SECTIONS } from "#links";
import { IslandSlot } from "#page/island-slot";

interface FooterLink {
  readonly label: string;
  readonly href: string;
  readonly badge?: string;
}

const COLUMNS: readonly { readonly title: string; readonly links: readonly FooterLink[] }[] = [
  { title: "Product", links: SECTIONS },
  {
    title: "Project",
    links: [
      { label: "Download", href: DOWNLOAD },
      { label: "Source", href: REPO },
      { label: "License", href: `${REPO}/blob/master/LICENSE`, badge: "MIT" },
    ],
  },
];

const LINK =
  "relative rounded-sm text-muted-foreground text-sm outline-none transition-colors duration-150 after:absolute after:-inset-x-1 after:-inset-y-1.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const Column = <M>(h: Html.H<M>, { links, title }: (typeof COLUMNS)[number]) =>
  h.div.key(title).children(
    h.h3.class("font-medium text-sm").children(title),
    h.ul.class("mt-4 space-y-3").children(
      links.map(({ badge, href, label }) =>
        h.li
          .key(label)
          .class("flex items-center gap-2")
          .children(
            h.a.class(LINK).attr("href", href).children(label),
            badge === undefined
              ? null
              : h.span
                  .class(
                    "rounded-full bg-success/10 px-1.5 py-px font-medium text-[0.625rem] text-success-foreground tabular-nums",
                  )
                  .children(badge),
          ),
      ),
    ),
  );

export const Footer = <M>(h: Html.H<M>) =>
  h.footer.class("relative mx-auto w-full max-w-[1328px] overflow-hidden px-4 sm:px-8").children(
    h.div
      .class(
        "grid gap-12 border-t pt-12 sm:pt-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)] lg:gap-16",
      )
      .children(
        h.div(
          h.a
            .class(
              "inline-flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )
            .attr("href", "/")
            .children(
              h.img.class("size-6").attrs({ alt: "", src: "/favicon.svg" }),
              h.span.class("font-heading font-semibold text-base tracking-tight").children("reeve"),
            ),
          h.p
            .class("mt-3 max-w-xs text-pretty text-muted-foreground text-sm leading-relaxed")
            .children("The AI-native, local-first budget."),
        ),
        h.nav
          .class("grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4")
          .attr("aria-label", "Footer")
          .children(COLUMNS.map((column) => Column(h, column))),
      ),
    h.div
      .class("pointer-events-none mt-10 select-none overflow-hidden sm:mt-14")
      .attrs({ "aria-hidden": "true", "data-reveal": "0.4" })
      .children(
        h.p
          .class(
            "bg-linear-to-b from-foreground/14 via-foreground/6 to-foreground/0 bg-clip-text text-center font-heading font-semibold text-[clamp(4rem,19vw,13.5rem)] text-transparent leading-[0.8] tracking-[-0.06em] waiting:opacity-0 shown:animate-rise",
          )
          .style({ "--rise": "16%", "--rise-time": "0.9s" })
          .children("reeve"),
      ),
    h.div
      .class(
        "relative flex flex-col gap-5 border-t py-6 lg:flex-row lg:items-center lg:justify-between",
      )
      .children(
        h.p
          .class("text-muted-foreground text-xs")
          .children("© 2026 reeve contributors. MIT licensed."),
        IslandSlot(h, "theme", "flex items-center gap-2"),
      ),
  );
