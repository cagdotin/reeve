import { ButtonLink } from "@reeve/ui-next/button";
import type { Html } from "effect/ui/html";
import { DOWNLOAD, REPO, SECTIONS } from "#links";

const LINK = "rounded-lg px-3 py-2 hover:bg-foreground/5";

export const Nav = <M>(h: Html.H<M>) =>
  h.header.class("fixed inset-x-2 top-2 z-30 sm:inset-x-4").children(
    h.div
      .class(
        "mx-auto flex h-16 max-w-[1320px] items-center justify-between rounded-[18px] bg-neutral-100/72 px-3 ps-6 backdrop-blur-xl dark:bg-neutral-900/72",
      )
      .children(
        h.a
          .class("flex items-center")
          .attr("href", "/")
          .children(
            h.img.class("h-6 dark:hidden").attrs({ alt: "reeve", src: "/logo-light.svg" }),
            h.img.class("hidden h-6 dark:block").attrs({ alt: "reeve", src: "/logo-dark.svg" }),
          ),
        h.nav
          .class("flex items-center gap-1 text-[0.9375rem]")
          .attr("aria-label", "Main")
          .children(
            SECTIONS.map(({ href, label }) =>
              h.a.key(href).class(LINK, "max-md:hidden").attr("href", href).children(label),
            ),
            h.a.class(LINK, "max-sm:hidden").attr("href", REPO).children("GitHub"),
            ButtonLink(h, DOWNLOAD, { class: "ms-2 h-10 rounded-xl px-4 sm:h-10" }).children(
              "Download",
            ),
          ),
      ),
  );
