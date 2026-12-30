import { Effect, Stream } from "effect";
import { HtmlMount } from "effect/ui/html";

export const STILL = "(prefers-reduced-motion: reduce)";

const revealOnce = (node: HTMLElement) =>
  HtmlMount.onScreen(node, { threshold: Number(node.dataset.reveal) }).pipe(
    Stream.takeUntil((onScreen) => onScreen),
    Stream.runForEach((onScreen) =>
      Effect.sync(() => {
        if (!onScreen || node.dataset.shown === "false") {
          node.dataset.shown = String(onScreen);
        }
      }),
    ),
  );

export const revealOnScroll = Effect.fn("Landing.revealOnScroll")(function* revealOnScroll() {
  if (globalThis.matchMedia(STILL).matches) {
    return;
  }

  yield* Effect.forEach(document.querySelectorAll<HTMLElement>("[data-reveal]"), revealOnce, {
    concurrency: "unbounded",
    discard: true,
  });
});
