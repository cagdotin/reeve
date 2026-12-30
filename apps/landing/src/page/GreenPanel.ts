import type { Html } from "effect/ui/html";

const FADES = {
  center: "[mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]",
  top: "[mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]",
};

export const GreenPanel = <M>(h: Html.H<M>, light: keyof typeof FADES, className: string) =>
  h.div
    .class("relative overflow-hidden rounded-[28px] bg-[#0B3A2E]", className)
    .children(
      h.div
        .class(
          "absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.14)_1px,transparent_1.2px)] bg-size-[6px_6px]",
          FADES[light],
        )
        .attr("aria-hidden", "true"),
    );
