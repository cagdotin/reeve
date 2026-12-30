import { toastManager } from "@reeve/ui/components/toast";

const reportFailure = (error: unknown) => {
  toastManager.add({
    type: "error",
    title: error instanceof Error ? error.message : String(error),
  });
};

export const inBackground = (task: PromiseLike<unknown> | undefined): void => {
  // oxlint-disable-next-line promise/prefer-await-to-then, promise/prefer-await-to-callbacks -- React event handlers are synchronous, so this one seam attaches the rejection handler a handler cannot await.
  Promise.resolve(task).catch(reportFailure);
};
