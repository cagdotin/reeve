import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Download } from "@reeve/ui-next/icons";
import { assetUrl, FOREST, PARCHMENT, svgSource } from "../../brand/assets.ts";
import { CopyButton } from "./copying.ts";
import type { Copying } from "./copying.ts";

const fileOf = (path: string) => path.split("/").at(-1) ?? path;

const downloadLink = <M>(h: Html.H<M>, path: string, label: string) =>
  ButtonLink(h, assetUrl(path), { variant: "ghost" })
    .attrs({ download: fileOf(path), "aria-label": `Download ${fileOf(path)}` })
    .children(Icon(h, Download), label);

const downloads = <M>(
  h: Html.H<M>,
  copying: Copying<M>,
  { png, svg }: { readonly png: string; readonly svg: string },
) =>
  h.div
    .class("mt-1.5 flex flex-wrap gap-0.5")
    .children(
      CopyButton(h, copying, svgSource(svg), "Copy SVG"),
      downloadLink(h, `svg/${svg}.svg`, "SVG"),
      downloadLink(h, `png/${png}.png`, "PNG"),
    );

interface LogoFile {
  readonly svg: string;
  readonly png: string;
}

interface LogoCard {
  readonly title: string;
  readonly text: string;
  readonly light: LogoFile;
  readonly dark: LogoFile;
  readonly imageClass: string;
}

const LOGOS: readonly LogoCard[] = [
  {
    title: "Full logo",
    text: "Our definitive mark and name together. Use it when people may not know reeve yet.",
    light: { svg: "logo-light", png: "logo-light" },
    dark: { svg: "logo-dark", png: "logo-dark" },
    imageClass: "h-16 w-auto max-md:h-12",
  },
  {
    title: "Mark",
    text: "The ledger R on its own, for places where the name is already clear.",
    light: { svg: "mark", png: "mark-1024" },
    dark: { svg: "mark-parchment", png: "mark-parchment-1024" },
    imageClass: "h-20 w-auto max-md:h-16",
  },
  {
    title: "Wordmark",
    text: "The name alone, set in Nunito Bold and outlined.",
    light: { svg: "wordmark", png: "wordmark" },
    dark: { svg: "wordmark-parchment", png: "wordmark-parchment" },
    imageClass: "h-12 w-auto max-md:h-10",
  },
];

const PANELS = [
  { name: "light", color: PARCHMENT },
  { name: "dark", color: FOREST },
] as const;

export const LogoCards = <M>(h: Html.H<M>, copying: Copying<M>) =>
  h.div.children(
    LOGOS.map((logo) =>
      h.section
        .key(logo.title)
        .class("mt-8")
        .children(
          h.h3.class("text-[15px] font-semibold").children(logo.title),
          h.p.class("mt-1 mb-3 max-w-2xl text-[13px] text-muted-foreground").children(logo.text),
          h.div.class("grid grid-cols-2 gap-3 max-md:grid-cols-1").children(
            PANELS.map(({ color, name }) =>
              h.div.key(name).children(
                h.div
                  .class("flex h-48 items-center justify-center rounded-lg border max-md:h-36")
                  .style({ backgroundColor: color })
                  .children(
                    h.img.class(logo.imageClass).attrs({
                      src: assetUrl(`svg/${logo[name].svg}.svg`),
                      alt: `${logo.title}, on ${name}`,
                    }),
                  ),
                downloads(h, copying, logo[name]),
              ),
            ),
          ),
        ),
    ),
  );

const MARK = { width: 632, height: 584, x: 112 };

const guides = <M>(h: Html.H<M>) => {
  const { height, width, x } = MARK;

  return h.g
    .attrs({
      stroke: "currentColor",
      "stroke-opacity": "0.35",
      "stroke-width": "2",
      "stroke-dasharray": "8 8",
    })
    .children(
      [0, width, -x, width + x].map((at) =>
        h.line.key(`across-${at}`).attrs({
          x1: String(at),
          x2: String(at),
          y1: String(-x - 60),
          y2: String(height + x + 60),
        }),
      ),
      [0, height, -x, height + x].map((at) =>
        h.line.key(`down-${at}`).attrs({
          y1: String(at),
          y2: String(at),
          x1: String(-x - 60),
          x2: String(width + x + 60),
        }),
      ),
    );
};

const CLEARANCES = [
  { side: "start", x: -MARK.x / 2, y: MARK.height / 2 + 20 },
  { side: "end", x: MARK.width + MARK.x / 2, y: MARK.height / 2 + 20 },
  { side: "above", x: MARK.width / 2, y: -MARK.x / 2 + 14 },
  { side: "below", x: MARK.width / 2, y: MARK.height + MARK.x / 2 + 14 },
];

const clearSpace = <M>(h: Html.H<M>) => {
  const { height, width, x } = MARK;

  return h.figure
    .class("m-0 flex items-center justify-center rounded-lg border p-6")
    .attr("aria-label", "Clear space around the mark")
    .style({ backgroundColor: PARCHMENT, color: FOREST })
    .children(
      h.svg
        .class("h-52 w-auto max-w-full")
        .attr("viewBox", `${-x - 60} ${-x - 60} ${width + 2 * x + 120} ${height + 2 * x + 120}`)
        .children(
          guides(h),
          h.image.attrs({
            href: assetUrl("svg/mark.svg"),
            width: String(width),
            height: String(height),
          }),
          h.g
            .attrs({
              fill: "currentColor",
              "font-size": "64",
              "font-weight": "500",
              "text-anchor": "middle",
            })
            .children(
              CLEARANCES.map(({ side, ...at }) =>
                h.svgText
                  .key(side)
                  .attrs({ x: String(at.x), y: String(at.y) })
                  .children("x"),
              ),
            ),
        ),
    );
};

const STEPS = [
  { label: "48", size: "h-12" },
  { label: "32", size: "h-8" },
  { label: "24", size: "h-6" },
  { label: "16", size: "h-4" },
];

export const LogoConstruction = <M>(h: Html.H<M>) =>
  h.div.class("my-5 grid grid-cols-[1fr_1.4fr] gap-3 max-md:grid-cols-1").children(
    clearSpace(h),
    h.div
      .class("flex flex-wrap items-center justify-center gap-x-8 gap-y-5 rounded-lg border p-6")
      .style({ backgroundColor: PARCHMENT, color: FOREST })
      .children(
        STEPS.map(({ label, size }) =>
          h.figure
            .key(label)
            .class("m-0 flex flex-col items-center gap-2")
            .children(
              h.img
                .class(cn(size, "w-auto"))
                .attrs({ src: assetUrl("svg/mark.svg"), alt: `The mark at ${label}px` }),
              h.figcaption.class("text-xs tabular-nums opacity-70").children(`${label}px`),
            ),
        ),
        h.figure
          .key("full-logo")
          .class("m-0 flex flex-col items-center gap-2")
          .children(
            h.img
              .class("h-5 w-auto")
              .attrs({ src: assetUrl("svg/logo-light.svg"), alt: "The full logo at its minimum" }),
            h.figcaption
              .class("text-xs tabular-nums opacity-70")
              .children("Full logo, 20px minimum"),
          ),
      ),
  );

const SIZES = [256, 128, 64, 32, 16];

const LARGEST_SHOWN = 112;

const PLATES = [
  { name: "light", plate: "#E9E7DB", ink: FOREST },
  { name: "dark", plate: "#072A21", ink: PARCHMENT },
];

export const AppIcons = <M>(h: Html.H<M>, copying: Copying<M>) =>
  h.div.class("my-6 grid grid-cols-2 gap-3 max-md:grid-cols-1").children(
    PLATES.map(({ ink, name, plate }) =>
      h.div.key(name).children(
        h.div
          .class("flex flex-wrap items-end justify-center gap-5 rounded-lg border p-6")
          .style({ backgroundColor: plate })
          .children(
            SIZES.map((size) => {
              const shown = String(Math.min(size, LARGEST_SHOWN));
              const src = assetUrl(`png/icon-${name}-${size}.png`);

              return h.figure
                .key(String(size))
                .class("m-0 flex flex-col items-center gap-1.5")
                .children(
                  h.img.attrs({
                    src,
                    srcset: `${src} 1x, ${assetUrl(`png/icon-${name}-${size * 2}.png`)} 2x`,
                    alt: `The ${name} app icon at ${size}px`,
                    width: shown,
                    height: shown,
                  }),
                  h.figcaption
                    .class("text-[11px] tabular-nums")
                    .style({ color: ink })
                    .children(String(size)),
                );
            }),
          ),
        downloads(h, copying, { svg: `icon-${name}`, png: `icon-${name}-1024` }),
      ),
    ),
  );
