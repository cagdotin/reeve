import type { Html } from "effect/ui/html";

const WEIGHTS = [
  { name: "Regular", value: "400", use: "Body text and tables" },
  { name: "Medium", value: "500", use: "Labels and navigation" },
  { name: "Semibold", value: "600", use: "Headings" },
  { name: "Bold", value: "700", use: "Dialog titles and key figures" },
];

const FIGURES = ["1,204.50", "87.25", "12,950.00", "-340.10"];

const face = <M>(h: Html.H<M>) =>
  h.div.class("flex flex-col justify-between rounded-xl border bg-card p-6").children(
    h.div.children(
      h.div.class("text-8xl leading-none font-semibold tracking-tight").children("Aa"),
      h.div.class("mt-3 text-2xl font-semibold tracking-tight").children("Geist"),
      h.p
        .class("mt-2 text-[13px] text-muted-foreground")
        .children("Words and figures. Geist Mono sets code."),
    ),
    h.a
      .class("mt-5 text-[13px] font-medium text-(--ink) underline underline-offset-2")
      .attrs({
        href: "https://fonts.google.com/specimen/Geist",
        target: "_blank",
        rel: "noreferrer",
      })
      .children("Get Geist"),
  );

const weights = <M>(h: Html.H<M>) =>
  h.ul.class("divide-y rounded-xl border bg-card").children(
    WEIGHTS.map(({ name, use, value }) =>
      h.li
        .key(value)
        .class("flex items-center gap-4 px-5 py-3.5")
        .children(
          h.span.class("text-2xl").style({ fontWeight: value }).children("Aa"),
          h.span
            .class("min-w-0 flex-1")
            .children(
              h.span.class("block text-sm").style({ fontWeight: value }).children(name),
              h.span.class("block text-xs text-muted-foreground").children(use),
            ),
          h.span.class("text-sm text-muted-foreground tabular-nums").children(value),
        ),
    ),
  );

export const Typography = <M>(h: Html.H<M>) =>
  h.div
    .class("my-6 grid grid-cols-[1fr_1.3fr] gap-3 max-md:grid-cols-1")
    .children(
      face(h),
      weights(h),
      h.div
        .class("rounded-xl border bg-card p-5")
        .children(
          h.div.class("text-sm font-medium").children("Figures"),
          h.p
            .class("mt-1 text-[13px] text-muted-foreground")
            .children("Money uses tabular figures, so columns line up."),
          h.div
            .class("mt-3 text-right text-sm tabular-nums")
            .children(FIGURES.map((figure) => h.div.key(figure).children(figure))),
        ),
      h.div
        .class("rounded-xl border bg-card p-5")
        .children(
          h.div.class("text-sm font-medium").children("Code"),
          h.p
            .class("mt-1 text-[13px] text-muted-foreground")
            .children("The system's monospace, only for formulas, JSON, commands and URLs."),
          h.pre
            .class("mt-3 overflow-hidden rounded-md bg-muted p-3 font-mono text-xs")
            .children("reeve budget show"),
        ),
    );
