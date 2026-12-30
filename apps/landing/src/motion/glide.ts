import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { STILL } from "#motion/reveal";

const TIMING = { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };

interface Place {
  readonly left: number;
  readonly top: number;
}

const placesIn = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>("[data-glide]")].map((piece) => ({
    piece,
    name: piece.dataset.glide ?? "",
    place: { left: piece.offsetLeft, top: piece.offsetTop },
  }));

export const stepsFrom = (before: Place | undefined, now: Place): Keyframe[] => {
  if (before === undefined) {
    return [{ opacity: 0, translate: "0 6px" }, {}];
  }

  const left = before.left - now.left;
  const top = before.top - now.top;

  return left === 0 && top === 0 ? [] : [{ translate: `${left}px ${top}px` }, {}];
};

export const Glide = Mount.makeStream(
  "Glide",
  { args: { on: Schema.String } },
  (root: HTMLElement, _first, changes) =>
    Stream.unwrap(
      Effect.gen(function* glide() {
        const last = new Map<string, Place>();

        const remember = (places: ReturnType<typeof placesIn>) => {
          last.clear();

          for (const { name, place } of places) {
            last.set(name, place);
          }
        };

        const move = () => {
          const places = placesIn(root);

          if (!globalThis.matchMedia(STILL).matches) {
            for (const { name, piece, place } of places) {
              piece.animate(stepsFrom(last.get(name), place), TIMING);
            }
          }

          remember(places);
        };

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const observer = new ResizeObserver(() => {
              remember(placesIn(root));
            });

            observer.observe(root);
            remember(placesIn(root));

            return observer;
          }),
          (observer) =>
            Effect.sync(() => {
              observer.disconnect();
            }),
        );

        return changes.pipe(
          Stream.drop(1),
          Stream.tap(() => Effect.sync(move)),
          Stream.drain,
        );
      }),
    ),
);
