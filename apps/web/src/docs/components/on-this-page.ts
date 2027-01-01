import type { Html, Markdown } from "effect/ui/html";
import { sectionsOf } from "../headings.ts";

const FEWEST_SECTIONS_TO_LIST = 3;

export const onThisPage = <M>(h: Html.H<M>, document: Markdown.Document) => {
  const sections = sectionsOf(document);
  return sections.length < FEWEST_SECTIONS_TO_LIST
    ? null
    : h.nav
        .class("sticky top-10 hidden w-52 shrink-0 self-start text-sm @5xl:block")
        .attr("aria-label", "On this page")
        .children(
          h.h2.class("mb-2 font-medium").children("On this page"),
          h.ul
            .class("border-s")
            .children(
              sections.map(({ id, text }) =>
                h.li
                  .key(id)
                  .children(
                    h.a
                      .class(
                        "block py-1 ps-3 text-muted-foreground underline-offset-2 hover:underline",
                      )
                      .attr("href", `#${id}`)
                      .children(text),
                  ),
              ),
            ),
        );
};
