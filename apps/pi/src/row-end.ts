import { useTitleRow, widestFree } from "@earendil-works/pi-roam/v1/web/chrome";
import type { TitleRow } from "@earendil-works/pi-roam/v1/web/chrome";
import { useLayoutEffect } from "react";
import type { RefObject } from "react";

const ROW_END = "--reeve-row-end";

const keepClear = (row: TitleRow, element: HTMLElement) => {
  const measure = () => {
    const { left, right } = element.getBoundingClientRect();
    const free = widestFree(row.free(), left, right);
    element.style.setProperty(ROW_END, `${free === undefined ? 0 : right - free.right}px`);
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(element);
  const stop = row.watch(measure);
  measure();
  return () => {
    stop();
    sizes.disconnect();
    element.style.removeProperty(ROW_END);
  };
};

export const useRowEnd = (drawn: RefObject<HTMLElement | null>) => {
  const row = useTitleRow();
  useLayoutEffect(
    () => (row === null || drawn.current === null ? undefined : keepClear(row, drawn.current)),
    [row, drawn],
  );
};
