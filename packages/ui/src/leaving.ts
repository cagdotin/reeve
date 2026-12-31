export const isStillIn = (field: Element) => field.ownerDocument.activeElement === field;

const switchedWindow = () =>
  globalThis.document !== undefined &&
  globalThis.document.activeElement instanceof HTMLInputElement;

export const onceLeft =
  <M>(message: M) =>
  (): M | undefined =>
    switchedWindow() ? undefined : message;
