import { focusedElement } from "./tree.ts";

export const isStillIn = (field: Element) => focusedElement() === field;

const switchedWindow = () =>
  globalThis.document !== undefined && focusedElement() instanceof HTMLInputElement;

export const onceLeft =
  <M>(message: M) =>
  (): M | undefined =>
    switchedWindow() ? undefined : message;
