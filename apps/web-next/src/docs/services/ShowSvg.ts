import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

const show = (figure: HTMLElement, svg: string) =>
  Effect.sync(() => {
    figure.innerHTML = svg;
  });

export const ShowSvg = Mount.makeStream(
  "ShowSvg",
  { args: { svg: Schema.String } },
  (figure: HTMLElement, first, changes) =>
    Stream.concat(Stream.make(first), changes).pipe(
      Stream.tap(({ svg }) => show(figure, svg)),
      Stream.drain,
    ),
);
