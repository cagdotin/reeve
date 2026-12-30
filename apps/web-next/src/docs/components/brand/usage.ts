import type { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck } from "@reeve/ui-next/icons";
import { assetUrl, BRASS, FOREST, PARCHMENT, PINE, SAGE } from "../../brand/assets.ts";

const SUGGESTED = [
  "Give the mark its clear space",
  "Use colors with adequate contrast",
  "Use the logos as provided",
  "Use the full logo when more context is needed",
];

const MARK = assetUrl("svg/mark.svg");

const stencil = <M>(h: Html.H<M>, background: string) =>
  h.div.style({
    background,
    width: "96px",
    height: "89px",
    maskImage: `url("${MARK}")`,
    maskSize: "contain",
    maskRepeat: "no-repeat",
  });

const mark = <M>(h: Html.H<M>, style: Html.Style = {}) =>
  h.img.class("h-20 w-auto").attrs({ src: MARK, alt: "" }).style(style);

const avoided = <M>(h: Html.H<M>) => [
  {
    text: "Stretching or squeezing the mark.",
    example: mark(h, { transform: "scaleX(1.5)" }),
  },
  {
    text: "Rotating or flipping the mark.",
    example: mark(h, { transform: "rotate(-24deg)" }),
  },
  {
    text: "Using gradients or several colors in the mark.",
    example: stencil(h, `linear-gradient(135deg, ${BRASS}, ${PINE})`),
  },
  {
    text: "Adding shadows or glows.",
    example: mark(h, { filter: `drop-shadow(5px 7px 5px ${FOREST}AA)` }),
  },
  {
    text: "Using colors without enough contrast.",
    example: stencil(h, SAGE),
  },
  {
    text: "Cropping the mark.",
    example: mark(h, { transform: "translate(62%, 30%) scale(1.4)" }),
  },
  {
    text: "Setting the name in another font.",
    example: h.span
      .class("flex items-center gap-2")
      .children(
        h.img.class("h-10 w-auto").attrs({ src: MARK, alt: "" }),
        h.span.class("font-serif text-3xl italic").children("reeve"),
      ),
  },
  {
    text: "Stacking the name on top of the mark.",
    example: h.span
      .class("relative flex items-center justify-center")
      .children(
        mark(h),
        h.img
          .class("absolute h-8 w-auto max-w-none")
          .attrs({ src: assetUrl("svg/wordmark.svg"), alt: "" }),
      ),
  },
];

export const BestPractices = <M>(h: Html.H<M>) =>
  h.div.class("contents").children(
    h.h3.class("mt-6 text-[15px] font-semibold").children("Suggested usage"),
    h.ul.class("mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-muted-foreground").children(
      SUGGESTED.map((text) =>
        h.li
          .key(text)
          .class("flex items-center gap-1.5")
          .children(Icon(h, CircleCheck, "size-4 shrink-0 text-(--ink)"), text),
      ),
    ),
    h.h3.class("mt-9 text-[15px] font-semibold").children("Things to avoid"),
    h.ul.class("mt-3 grid grid-cols-4 gap-x-3 gap-y-4 max-lg:grid-cols-2").children(
      avoided(h).map(({ example, text }) =>
        h.li.key(text).children(
          h.div
            .class(
              "relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border",
            )
            .style({ backgroundColor: PARCHMENT, color: FOREST })
            .children(
              example,
              h.svg
                .class("pointer-events-none absolute inset-0 size-full")
                .attrs({ "aria-hidden": "true", viewBox: "0 0 100 100" })
                .children(
                  h.line.attrs({
                    x1: "10",
                    y1: "90",
                    x2: "90",
                    y2: "10",
                    stroke: "#C4512F",
                    "stroke-width": "1",
                  }),
                ),
            ),
          h.p.class("mt-1.5 text-xs text-muted-foreground").children(text),
        ),
      ),
    ),
  );

const COMMANDS = ["reeve budget show", "reeve reports net-worth", "reeve mcp"];

export const InUse = <M>(h: Html.H<M>) =>
  h.div.class("my-6 grid grid-cols-2 gap-3 max-md:grid-cols-1").children(
    h.figure
      .class("col-span-2 m-0 overflow-hidden rounded-xl border max-md:col-span-1")
      .children(
        h.img
          .class("w-full")
          .attrs({ src: assetUrl("png/social-card.png"), alt: "reeve's link preview" }),
      ),
    h.figure
      .class("m-0 rounded-xl border p-5")
      .attr("aria-label", "A browser tab")
      .style({ backgroundColor: "#E9E7DB" })
      .children(
        h.div
          .class("flex w-fit max-w-full items-center gap-2 rounded-t-lg px-3 py-2 text-[13px]")
          .style({ backgroundColor: PARCHMENT, color: FOREST })
          .children(
            h.img.class("size-4").attrs({ src: assetUrl("png/icon-light-32.png"), alt: "" }),
            "reeve – Budget",
          ),
        h.div.class("h-16 rounded-b-lg rounded-tr-lg").style({ backgroundColor: PARCHMENT }),
      ),
    h.figure
      .class("m-0 rounded-xl p-5 font-mono text-xs leading-relaxed")
      .attr("aria-label", "The command line")
      .style({ backgroundColor: FOREST, color: PARCHMENT })
      .children(
        COMMANDS.map((command) =>
          h.div.key(command).children(h.span.style({ color: SAGE }).children("$"), ` ${command}`),
        ),
      ),
  );
