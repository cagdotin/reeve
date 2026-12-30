import { Schema } from "effect";

export const PANE_MIN = 320;

export const PANE_MAX = 640;

export const PANE_DEFAULT = 400;

export const HANDLE = 8;

export const PAGE_MIN = 600;

export type DockMode = "docked" | "overlay" | "screen";

export const roomFor = (hostWidth: number) => Math.min(PANE_MAX, hostWidth - HANDLE - PAGE_MIN);

export const dockMode = (phone: boolean, room: number): DockMode => {
  if (phone) {
    return "screen";
  }

  return room >= PANE_MIN ? "docked" : "overlay";
};

const decodeWidth = Schema.decodeUnknownOption(
  Schema.FiniteFromString.pipe(
    Schema.check(Schema.isBetween({ minimum: PANE_MIN, maximum: PANE_MAX })),
  ),
);

export const savedPaneWidth = decodeWidth;

export const clampWidth = (width: number, room: number) =>
  Math.min(Math.max(width, PANE_MIN), room);

const STEP = 16;

const BIG_STEP = 64;

export const widthAfterKey = (
  key: string,
  { shift, width }: { readonly shift: boolean; readonly width: number },
): number | undefined => {
  const step = shift ? BIG_STEP : STEP;

  return new Map([
    ["ArrowLeft", width + step],
    ["ArrowRight", width - step],
    ["Home", PANE_MAX],
    ["End", PANE_MIN],
    ["Enter", PANE_DEFAULT],
  ]).get(key);
};
