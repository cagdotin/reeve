import type { Step } from "./step.ts";

export interface Push {
  readonly at: number;
  readonly x: number;
  readonly y: number;
  readonly scrolls: boolean;
}

export interface Gesture {
  readonly at: number;
  readonly x: number;
  readonly y: number;
  readonly decided: boolean;
}

interface Swiped {
  readonly gesture: Gesture;
  readonly step: Step | null;
}

const PAUSE_MS = 150;

const FADED_PX = 2;

const VERTICAL_PX = 12;

const SWIPE_PX = 140;

export const AT_REST: Gesture = { at: Number.NEGATIVE_INFINITY, x: 0, y: 0, decided: false };

const isFaded = ({ x, y }: Push) => Math.abs(x) + Math.abs(y) <= FADED_PX;

const follow = (before: Gesture, push: Push): Swiped => {
  const x = before.x + push.x;
  const y = before.y + push.y;
  const across = Math.abs(x);
  const along = Math.abs(y);
  const moved = { at: push.at, x, y };
  if ((push.scrolls && push.x !== 0) || (along > VERTICAL_PX && along > across)) {
    return { gesture: { ...moved, decided: true }, step: null };
  }
  if (across < SWIPE_PX) {
    return { gesture: { ...moved, decided: false }, step: null };
  }
  const step = x < 0 ? "back" : "forward";
  return { gesture: { ...moved, decided: true }, step: across >= along * 2 ? step : null };
};

export const swiped = (gesture: Gesture, push: Push): Swiped => {
  if (push.at - gesture.at > PAUSE_MS) {
    return follow(AT_REST, push);
  }
  if (!gesture.decided) {
    return follow(gesture, push);
  }
  return {
    gesture: isFaded(push) ? { ...AT_REST, at: push.at } : { ...gesture, at: push.at },
    step: null,
  };
};
