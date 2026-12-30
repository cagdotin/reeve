import type { Html } from "effect/ui/html";
import type { Frame, Script } from "#demos/script";

const VERSIONS = [
  { label: "Import", who: "App", when: "Oct 2", lines: [0.9, 0.6, 0.75, 0.3] },
  { label: "Set budget", who: "CLI", when: "Oct 3", lines: [0.9, 0.82, 0.5, 0.64] },
  { label: "Move money", who: "App", when: "Oct 9", lines: [0.7, 0.88, 0.62, 0.8] },
  { label: "Recategorize", who: "Agent", when: "Oct 12", lines: [0.96, 0.7, 0.86, 0.45] },
  { label: "Split", who: "You", when: "Today", lines: [0.8, 0.94, 0.58, 0.72] },
] as const;

const LATEST = VERSIONS.length - 1;

export const historyScript: Script = {
  waits: VERSIONS.map(() => 900),
  start: () => 0,
  stop: () => LATEST,
};

export const History = <M>(h: Html.H<M>, { step }: Frame) => {
  const { label, lines, when, who } = VERSIONS[step] ?? VERSIONS[0];

  return h.div.class("flex h-full flex-col justify-center gap-6 p-4 sm:p-5").children(
    h.div.class("rounded-lg border bg-background p-3 shadow-xs/5").children(
      h.div
        .class("mb-2.5 flex items-center justify-between text-[0.625rem] text-muted-foreground")
        .children(
          h.span.class("font-medium font-mono text-foreground").children(label),
          h.span.class("tabular-nums").children(`${who} · ${when}`),
        ),
      h.div.class("space-y-1.5").children(
        lines.map((width, index) =>
          h.div
            .key(String(index))
            .class(
              "h-1.5 origin-left rounded-full transition-[scale] duration-400 ease-glide",
              index === 0 ? "bg-foreground/70" : "bg-foreground/15",
            )
            .style({ scale: `${width} 1` }),
        ),
      ),
    ),
    h.div.class("relative flex items-center justify-between px-1").children(
      h.span.class("absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-border"),
      VERSIONS.map((version, index) =>
        h.span
          .key(version.label)
          .class(
            "relative size-2 rounded-full transition-colors duration-200",
            index <= step ? "bg-foreground/60" : "bg-border",
          ),
      ),
      h.span
        .class(
          "pointer-events-none absolute inset-y-0 right-2 left-2 transition-[translate] duration-400 ease-glide",
        )
        .style({ translate: `${(step / LATEST) * 100}%` })
        .children(
          h.span.class(
            "absolute top-1/2 left-0 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-emerald-500 shadow-sm",
          ),
        ),
    ),
  );
};
