import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { BRASS, COLORS, FOREST, PARCHMENT, PINE, SAGE } from "../../brand/assets.ts";
import type { BrandColor } from "../../brand/assets.ts";
import { contrast, hslOf, rgbOf, wcagLevel } from "../../brand/contrast.ts";
import { DATA_COLORS } from "@reeve/ui-next/charts/palette";
import type { Copying } from "./copying.ts";

const inkOn = (hex: string) =>
  contrast(hex, FOREST) >= contrast(hex, PARCHMENT) ? FOREST : PARCHMENT;

const AREAS = new Map([
  ["Parchment", "max-xl:col-span-2 xl:col-span-5 xl:col-start-1 xl:row-span-2 xl:row-start-1"],
  ["Forest", "max-xl:col-span-2 xl:col-span-7 xl:col-start-6 xl:row-start-1"],
  ["Pine", "xl:col-span-3 xl:col-start-6 xl:row-start-2"],
  ["Sage", "xl:col-span-2 xl:col-start-9 xl:row-start-2"],
  ["Brass", "max-xl:col-span-2 xl:col-span-2 xl:col-start-11 xl:row-start-2"],
]);

const swatch = <M>(h: Html.H<M>, { copied, onCopy }: Copying<M>, { hex, name, role }: BrandColor) =>
  h.button
    .key(name)
    .class(
      cn(
        "flex min-h-32 cursor-pointer flex-col justify-between rounded-xl border p-4 text-start outline-hidden transition-transform hover:scale-[1.01] focus-visible:ring-2 focus-visible:ring-ring",
        AREAS.get(name),
      ),
    )
    .attrs({ type: "button", "aria-label": `Copy ${name} ${hex}` })
    .style({ backgroundColor: hex, color: inkOn(hex) })
    .on("click", onCopy(hex))
    .children(
      h.span.children(
        h.span.class("block text-lg font-semibold").children(name),
        h.span.class("mt-1 block max-w-64 text-xs opacity-80").children(role),
      ),
      h.span
        .class("mt-4 block text-xs tabular-nums")
        .children(
          h.span.class("block font-medium").children(copied === hex ? "Copied" : hex),
          h.span.class("block opacity-75").children(`RGB ${rgbOf(hex)}`),
          h.span.class("block opacity-75").children(`HSL ${hslOf(hex)}`),
        ),
    );

export const ColorMosaic = <M>(h: Html.H<M>, copying: Copying<M>) =>
  h.div
    .class("my-6 grid grid-cols-2 gap-3 xl:auto-rows-fr xl:grid-cols-12")
    .children(COLORS.map((color) => swatch(h, copying, color)));

const PAIRS = [
  { text: FOREST, on: PARCHMENT, label: "Forest on Parchment" },
  { text: PARCHMENT, on: FOREST, label: "Parchment on Forest" },
  { text: PINE, on: PARCHMENT, label: "Pine on Parchment" },
  { text: SAGE, on: FOREST, label: "Sage on Forest" },
  { text: BRASS, on: FOREST, label: "Brass on Forest" },
  { text: PARCHMENT, on: PINE, label: "Parchment on Pine" },
  { text: FOREST, on: SAGE, label: "Forest on Sage" },
  { text: BRASS, on: PARCHMENT, label: "Brass on Parchment" },
];

export const ColorPairings = <M>(h: Html.H<M>) =>
  h.ul.class("my-5 grid grid-cols-4 gap-3 max-lg:grid-cols-2").children(
    PAIRS.map(({ label, on, text }) => {
      const ratio = contrast(text, on);

      return h.li
        .key(label)
        .class("overflow-hidden rounded-lg border")
        .children(
          h.div
            .class("flex h-20 items-center justify-center text-3xl font-semibold")
            .attr("aria-hidden", "true")
            .style({ backgroundColor: on, color: text })
            .children("Aa"),
          h.div
            .class("bg-card p-2.5 text-xs")
            .children(
              h.div.class("font-medium").children(label),
              h.div
                .class("mt-0.5 text-muted-foreground tabular-nums")
                .children(`${ratio.toFixed(1)}:1 · ${wcagLevel(ratio)}`),
            ),
        );
    }),
  );

export const DataColors = <M>(h: Html.H<M>, { copied, onCopy }: Copying<M>) =>
  h.div.class("my-5 grid gap-4").children(
    DATA_COLORS.map(({ hues, label }) =>
      h.div.key(label).children(
        h.div.class("mb-1.5 text-xs font-medium").children(label),
        h.div.class("grid grid-cols-8 gap-2 max-md:grid-cols-4").children(
          hues.map((hex) =>
            h.button
              .key(hex)
              .class(
                "flex min-w-0 cursor-pointer flex-col gap-1 rounded-md text-start outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              )
              .attrs({ type: "button", "aria-label": `Copy ${hex}` })
              .on("click", onCopy(hex))
              .children(
                h.span.class("h-9 w-full rounded-md").style({ backgroundColor: hex }),
                h.span
                  .class("truncate text-[11px] text-muted-foreground tabular-nums")
                  .children(copied === hex ? "Copied" : hex.toUpperCase()),
              ),
          ),
        ),
      ),
    ),
  );
