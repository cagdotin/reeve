import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import { FileText, Search as SearchIcon } from "lucide";
import type { Frame, Script } from "#demos/script";
import { Highlighted } from "#islands/highlight";
import { Glide } from "#motion/glide";

const REPORTS = [
  { title: "Net worth", about: "Assets and debts over time" },
  { title: "Cash flow", about: "Money in and out by month" },
  { title: "Balance forecast", about: "Where each account is heading" },
  { title: "Sankey", about: "From payees through categories" },
  { title: "Monte Carlo", about: "Will the pot last?" },
  { title: "Crossover point", about: "When investments cover spending" },
  { title: "Age of money", about: "How long a dollar sits" },
  { title: "Budget analysis", about: "Budgeted against spent" },
];

const SHOWN = 3;

const FRAMES = ["forecast", "carlo", "flow"].flatMap((word) => [
  { typed: "", wait: 260, rests: false },
  ...Array.from({ length: word.length }, (_letter, index) => ({
    typed: word.slice(0, index + 1),
    wait: 55,
    rests: false,
  })),
  { typed: word, wait: 1150, rests: false },
  { typed: word, wait: 350, rests: true },
]);

const nextRest = (step: number) => FRAMES.findIndex(({ rests }, index) => rests && index >= step);

export const searchScript: Script = {
  waits: FRAMES.map(({ wait }) => wait),
  start: nextRest,
  stop: nextRest,
};

export const Search = <M>(h: Html.H<M>, { playing, step }: Frame) => {
  const query = FRAMES[step]?.typed ?? "";

  const results = REPORTS.filter(({ title }) => title.toLowerCase().includes(query)).slice(
    0,
    SHOWN,
  );

  return h.div.class("flex h-full flex-col p-4 sm:p-5").children(
    h.div
      .class("flex h-9 items-center gap-2 rounded-lg border bg-background px-3 shadow-xs/5")
      .children(
        Icon(h, SearchIcon, "size-3.5 text-muted-foreground"),
        h.span
          .class("font-mono text-xs")
          .children(
            query,
            h.span.class(
              "ms-px inline-block h-3.5 w-px translate-y-0.5 bg-foreground",
              playing ? "animate-caret-blink" : "opacity-0",
            ),
          ),
        h.span
          .class("ms-auto font-mono text-[0.625rem] text-muted-foreground tabular-nums")
          .children(`${results.length} ${results.length === 1 ? "report" : "reports"}`),
      ),
    h.ul
      .class("relative mt-2 flex-1 space-y-1")
      .onMount(Glide({ on: results.map(({ title }) => title).join(",") }))
      .children(
        results.map(({ about, title }) =>
          h.li
            .key(title)
            .class("flex items-center gap-2.5 rounded-lg bg-background/60 px-2.5 py-2")
            .attr("data-glide", title)
            .children(
              Icon(h, FileText, "size-3.5 shrink-0 text-muted-foreground"),
              h.span
                .class("truncate text-xs")
                .children(
                  Highlighted(
                    h,
                    title,
                    query,
                    "rounded-sm bg-emerald-500/12 font-semibold text-emerald-600 dark:text-emerald-400",
                  ),
                ),
              h.span
                .class("ms-auto hidden shrink-0 text-[0.625rem] text-muted-foreground sm:block")
                .children(about),
            ),
        ),
      ),
  );
};
