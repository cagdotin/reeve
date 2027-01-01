import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { nextFrame } from "./next-frame.ts";

const MARGIN = 48;

const scrollerOf = (element: Element): Element | null => {
  const parent = element.parentElement;
  if (parent === null) {
    return null;
  }
  return parent.scrollHeight > parent.clientHeight &&
    /auto|scroll/u.test(getComputedStyle(parent).overflowY)
    ? parent
    : scrollerOf(parent);
};

const reveal = (list: HTMLElement) => {
  const row = list.querySelector('[aria-current="page"]');
  const scroller = row === null ? null : scrollerOf(row);
  if (row === null || scroller === null) {
    return;
  }
  const seen = scroller.getBoundingClientRect();
  const { bottom, top } = row.getBoundingClientRect();
  if (top < seen.top || bottom > seen.bottom - MARGIN) {
    scroller.scrollTop += top - seen.top - scroller.clientHeight / 2;
  }
};

export const RevealCurrent = Mount.makeStream(
  "RevealCurrent",
  { args: { at: Schema.String } },
  (list: HTMLElement, first, changes) =>
    Stream.succeed(first).pipe(
      Stream.concat(changes),
      Stream.tap(() =>
        nextFrame.pipe(
          Effect.andThen(
            Effect.sync(() => {
              reveal(list);
            }),
          ),
        ),
      ),
      Stream.drain,
    ),
);
