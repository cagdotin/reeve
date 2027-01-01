import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { ChatWidth } from "./own.web.ts";

const USUAL = 420;

const NARROWEST = 320;

const KEY_STEP = 16;

const KEYS = new Map([
  ["ArrowLeft", KEY_STEP],
  ["ArrowRight", -KEY_STEP],
]);

export const useSidePanel = () => {
  const [kept, keep] = usePageSlot(ChatWidth);
  const [dragged, setDragged] = useState<number | null>(null);
  const width = Math.max(NARROWEST, dragged ?? kept ?? USUAL);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    const from = event.clientX;
    handle.setPointerCapture(event.pointerId);
    const widthAt = ({ clientX }: { readonly clientX: number }) =>
      Math.max(NARROWEST, width + from - clientX);
    const move = (moved: globalThis.PointerEvent) => {
      setDragged(widthAt(moved));
    };
    const end = (ended: globalThis.PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      keep(widthAt(ended));
      setDragged(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = KEYS.get(event.key);
    if (step !== undefined) {
      event.preventDefault();
      keep(Math.max(NARROWEST, width + step));
    }
  };
  return {
    width,
    splitter: {
      role: "separator",
      tabIndex: 0,
      "aria-orientation": "vertical",
      "aria-valuemin": NARROWEST,
      "aria-valuenow": Math.round(width),
      onPointerDown,
      onKeyDown,
    },
  } as const;
};
