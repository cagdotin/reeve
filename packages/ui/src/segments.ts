import { Effect, Schema, Stream } from "effect";
import type { View } from "effect/ui";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

const TRAIL_START = 0.1;

const TRAIL_WIDTH = 0.8;

const place = (track: HTMLElement, active: number) => {
  const segment = track.querySelectorAll<HTMLElement>("[data-segment]")[active];
  if (segment === undefined || segment.offsetWidth === 0) {
    return;
  }
  const { offsetLeft: x, offsetWidth: width } = segment;
  const sizes = {
    "--segment-x": x,
    "--segment-w": width,
    "--segment-trail-x": x + width * TRAIL_START,
    "--segment-trail-w": width * TRAIL_WIDTH,
    "--segment-end": track.offsetWidth - x - width,
  };
  for (const [name, value] of Object.entries(sizes)) {
    track.style.setProperty(name, `${value}px`);
  }
  if (!("placed" in track.dataset)) {
    track.getBoundingClientRect();
    track.dataset.placed = "";
  }
};

const TrackSegments = Mount.makeStream(
  "TrackSegments",
  { args: { active: Schema.Finite } },
  (track: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* trackSegments() {
        const current = { ...first };
        const measure = () => {
          place(track, current.active);
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const observer = new ResizeObserver(measure);
            observer.observe(track);
            for (const segment of track.querySelectorAll("[data-segment]")) {
              observer.observe(segment);
            }
            measure();
            return observer;
          }),
          (observer) =>
            Effect.sync(() => {
              observer.disconnect();
            }),
        );

        return changes.pipe(
          Stream.tap(({ active }) =>
            Effect.sync(() => {
              current.active = active;
              measure();
            }),
          ),
          Stream.drain,
        );
      }),
    ),
);

const SEGMENT =
  "inline-flex h-7 items-center justify-center whitespace-nowrap rounded-md px-3 text-[13px] font-medium";

const MOVES = "transition-none motion-safe:in-data-placed:transition-[transform,width,clip-path]";

interface Segment {
  readonly key: string;
  readonly label: string;
}

interface SegmentLook {
  readonly class: string;
  readonly label: string;
}

interface SegmentsOptions<M, R, S extends Segment> {
  readonly name: string;
  readonly items: readonly S[];
  readonly active: number;
  readonly class?: string;
  readonly item: (item: S, look: SegmentLook, index: number) => View.Content<M, R>;
}

const LOOK = cn(
  SEGMENT,
  "cursor-pointer text-muted-foreground outline-none transition-colors duration-200 ease-fey hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
);

export const Segments = <M, R, S extends Segment>(
  h: Html.H<M>,
  options: SegmentsOptions<M, R, S>,
) => {
  const shown = options.items[options.active] !== undefined;
  return h.div
    .key(options.name)
    .class(cn("relative isolate inline-flex select-none rounded-lg bg-muted p-0.5", options.class))
    .attr("data-slot", "segments")
    .onMount(TrackSegments({ active: options.active }))
    .children(
      shown
        ? h.span
            .class("pointer-events-none absolute inset-y-0.5 left-0 -z-10 w-full")
            .attr("aria-hidden", "true")
            .style({ filter: "url(#segments-goo)" })
            .children(
              h.span
                .attr("data-slot", "segments-trail")
                .class(
                  cn(
                    "absolute inset-y-px left-0 w-(--segment-trail-w,0) translate-none transform-[translateX(var(--segment-trail-x,0px))] rounded-md bg-selected duration-420 ease-[cubic-bezier(0.34,1.3,0.64,1)]",
                    MOVES,
                  ),
                ),
              h.span.class(
                cn(
                  "absolute inset-y-0 left-0 w-(--segment-w,0) translate-none transform-[translateX(var(--segment-x,0px))] rounded-md bg-selected duration-260 ease-[cubic-bezier(0.34,1.2,0.64,1)]",
                  MOVES,
                ),
              ),
            )
        : null,
      options.items.map((item, index) =>
        options.item(item, { class: LOOK, label: item.label }, index),
      ),
      shown
        ? h.span
            .class(
              cn(
                "pointer-events-none absolute inset-0 flex p-0.5 text-selected-foreground opacity-0 duration-260 ease-[cubic-bezier(0.34,1.2,0.64,1)] in-data-placed:opacity-100 [clip-path:inset(2px_var(--segment-end,0px)_2px_var(--segment-x,0px)_round_calc(var(--radius)*0.8))]",
                MOVES,
              ),
            )
            .attr("aria-hidden", "true")
            .children(
              options.items.map((item) => h.span.key(item.key).class(SEGMENT).children(item.label)),
            )
        : null,
    );
};
