import { Option, Stream } from "effect";
import type { Step } from "../step.ts";
import { AT_REST, swiped } from "../swipe.ts";
import type { Push } from "../swipe.ts";

const FLOATING = "dialog, [popover]";

const SCROLLS = new Set(["auto", "scroll"]);

const canScroll = (element: Element, x: number) => {
  const room = element.scrollWidth - element.clientWidth;
  const left = x < 0 ? element.scrollLeft : room - element.scrollLeft;
  return room > 0 && left > 1 && SCROLLS.has(getComputedStyle(element).overflowX);
};

const scrollsUnder = (target: Element, x: number) => {
  for (let at: Element | null = target; at !== null; at = at.parentElement) {
    if (canScroll(at, x)) {
      return true;
    }
  }
  return false;
};

const pushOf = (event: WheelEvent): Option.Option<Push> => {
  const { ctrlKey, deltaMode, deltaX, deltaY, shiftKey, target, timeStamp } = event;
  const byTrackpad = !ctrlKey && !shiftKey && deltaMode === WheelEvent.DOM_DELTA_PIXEL;
  return byTrackpad && target instanceof Element && target.closest(FLOATING) === null
    ? Option.some({
        at: timeStamp,
        x: deltaX,
        y: deltaY,
        scrolls: Math.abs(deltaX) > Math.abs(deltaY) && scrollsUnder(target, deltaX),
      })
    : Option.none();
};

export const swipes: Stream.Stream<Step> = Stream.suspend(() =>
  Stream.fromEventListener<WheelEvent>(globalThis.window, "wheel", { passive: true }).pipe(
    Stream.mapAccum(
      () => AT_REST,
      (gesture, event) =>
        Option.match(pushOf(event), {
          onNone: () => [gesture, []] as const,
          onSome: (push) => {
            const next = swiped(gesture, push);
            return [next.gesture, next.step === null ? [] : [next.step]] as const;
          },
        }),
    ),
  ),
);
