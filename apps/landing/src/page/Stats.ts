import { cn } from "@reeve/ui-next/cn";
import type { Html } from "effect/ui/html";
import { Section, SplitHeading } from "#page/heading";

interface Stat {
  readonly value: number;
  readonly prefix?: string;
  readonly label: string;
  readonly caption: string;
}

const STATS: readonly Stat[] = [
  {
    value: 148,
    label: "Operations",
    caption: "One catalog behind the app, API, MCP and CLI",
  },
  { value: 14, label: "Report types", caption: "Each one can be a widget on a dashboard" },
  { value: 3, label: "Category levels", caption: "Categories nest inside categories" },
  { value: 0, prefix: "$", label: "Price", caption: "MIT licensed, no subscription" },
];

const Ruler = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "relative h-3 text-foreground/15 waiting:[clip-path:inset(0_100%_0_0)] shown:animate-wipe",
    )
    .attr("aria-hidden", "true")
    .children(
      h.div.class("absolute inset-x-0 bottom-0 h-px bg-border"),
      h.div.class(
        "absolute inset-x-0 bottom-0 h-1.5 bg-[repeating-linear-gradient(to_right,currentColor_0_1px,transparent_1px_8px)] [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]",
      ),
      h.div
        .class("absolute inset-0 hidden grid-cols-4 lg:grid")
        .children(
          STATS.map(({ label }) => h.span.key(label).class("h-3 w-px self-end bg-foreground/40")),
        ),
    );

const Figure = <M>(h: Html.H<M>, { prefix, value }: Stat, index: number) =>
  h.dd
    .class(
      "order-1 flex items-baseline font-bold font-heading text-[2.5rem] leading-none tracking-[-0.04em] sm:text-6xl lg:text-[4.25rem]",
    )
    .children(
      h.span.class("sr-only").children(`${prefix ?? ""}${value}`),
      prefix === undefined
        ? null
        : h.span
            .class("me-0.5 text-[0.55em] text-muted-foreground tracking-tight")
            .attr("aria-hidden", "true")
            .children(prefix),
      h.span
        .class("inline-grid tabular-nums *:col-start-1 *:row-start-1")
        .attr("aria-hidden", "true")
        .children(
          h.span.class("invisible").children(String(value)),
          h.span
            .class("counted waiting:[--count:0] shown:animate-count")
            .style({ "--to": String(value), "--delay": `${150 + index * 120}ms` }),
        ),
    );

export const Stats = <M>(h: Html.H<M>) =>
  Section(h).children(
    SplitHeading(h, {
      eyebrow: "Under the hood",
      title: "A real ledger, built for agents.",
      description: "Every one of them is open to you, your scripts and your agents.",
    }),
    h.div
      .class("mt-12 sm:mt-14")
      .attr("data-reveal", "0.5")
      .children(
        Ruler(h),
        h.dl.class("grid grid-cols-2 border-b lg:grid-cols-4").children(
          STATS.map((stat, index) =>
            h.div
              .key(stat.label)
              .class(
                cn(
                  "flex flex-col py-7 ps-4 pe-3 waiting:opacity-0 shown:animate-rise sm:py-9 sm:ps-6",
                  index % 2 === 1 ? "border-l" : "max-lg:ps-0",
                  index === 0 && "lg:ps-0",
                  index === 2 && "lg:border-l",
                  index >= 2 && "max-lg:border-t",
                ),
              )
              .style({ "--delay": `${150 + index * 80}ms`, "--rise-time": "0.6s" })
              .children(
                h.dt.class("order-2 mt-3 font-medium text-sm").children(stat.label),
                Figure(h, stat, index),
                h.dd
                  .class("order-3 mt-1 text-pretty text-muted-foreground text-xs leading-relaxed")
                  .children(stat.caption),
              ),
          ),
        ),
      ),
  );
