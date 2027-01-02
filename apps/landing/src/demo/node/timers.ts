export const setImmediate = (run: () => void) => {
  queueMicrotask(run);
};
