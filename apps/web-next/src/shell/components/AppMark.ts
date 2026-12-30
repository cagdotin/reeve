import type { Html } from "effect/ui/html";
import mark from "../../../../../docs/brand/svg/mark.svg?url";

export const AppMark = <M>(h: Html.H<M>) =>
  h.span
    .class(
      "block aspect-632/584 h-3.5 shrink-0 bg-foreground mask-contain mask-center mask-no-repeat",
    )
    .attr("aria-hidden", "true")
    .style({ maskImage: `url("${mark}")` });
