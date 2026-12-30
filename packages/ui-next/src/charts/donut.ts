import type { Html } from "effect/ui/html";
import { ringSlices, sliceAt, slicePath, sliceMiddle } from "./geometry/ring.ts";
import type { Tip } from "./parts.ts";
import { ChartFrame, remembered } from "./state.ts";
import type { ChartFrameOptions } from "./state.ts";
import { CHROME } from "./theme.ts";

export interface DonutPart {
  readonly key: string;
  readonly value: number;
  readonly color: string;
}

export interface DonutOptions<M, R> extends ChartFrameOptions {
  readonly parts: readonly DonutPart[];
  readonly tooltip: Tip<M, R>;
}

export const DonutChart = <M, R>(h: Html.H<M>, options: DonutOptions<M, R>) => {
  const { parts, tooltip } = options;

  const ringAt = remembered((width, height) =>
    ringSlices(
      parts.map((part) => part.value),
      width,
      height,
    ),
  );

  return ChartFrame(h, {
    ...options,
    count: parts.length,
    draw: (view) => {
      const ring = ringAt(view);
      const index = view.pointer === null ? view.index : sliceAt(ring, view.pointer);
      const slice = index === null ? undefined : ring.slices[index];
      const content = index === null ? null : tooltip(index);

      return {
        drawn: h.g
          .attrs({ stroke: CHROME.surface, "stroke-width": "2" })
          .children(
            ring.slices.map((each, place) =>
              h.path
                .key(parts[place]?.key ?? String(place))
                .attrs({ d: slicePath(ring, each), fill: parts[place]?.color }),
            ),
          ),
        shown:
          slice === undefined || content === null
            ? null
            : {
                at: sliceMiddle(ring, slice),
                within: { x: 5, y: 5, width: view.width - 10, height: view.height - 10 },
                content,
              },
      };
    },
  });
};
