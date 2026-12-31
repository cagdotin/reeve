import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

export const POPUP_ROOT = "popup-root";

const openerOf = (focused: Element | null): Element | null =>
  focused?.closest(`[data-slot=${POPUP_ROOT}]`)?.firstElementChild ?? focused;

const giveBack = (dialog: HTMLElement, opener: Element | null) => {
  const { activeElement: focused } = document;
  const isLost = focused === null || focused === document.body || dialog.contains(focused);

  if (isLost && opener instanceof HTMLElement) {
    opener.focus({ preventScroll: true });
  }
};

const afterFrames = (frames: number, act: () => void) => {
  globalThis.requestAnimationFrame(() => {
    if (frames <= 1) {
      act();
    } else {
      afterFrames(frames - 1, act);
    }
  });
};

const FRAMES_FOR_THE_DIALOG = 3;

export const ReturnFocus = Mount.makeStream(
  "ReturnFocus",
  { args: { open: Schema.Boolean } },
  (dialog: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* returnFocus() {
        const now = { open: first.open, opener: openerOf(document.activeElement) };

        const giveBackLater = Effect.sync(() => {
          const { opener } = now;

          afterFrames(FRAMES_FOR_THE_DIALOG, () => {
            giveBack(dialog, opener);
          });
        });

        yield* Effect.addFinalizer(() => (now.open ? giveBackLater : Effect.void));

        const remembering = Stream.fromEventListener<FocusEvent>(document, "focusin").pipe(
          Stream.tap(({ target }) =>
            Effect.sync(() => {
              if (target instanceof Element && !dialog.contains(target)) {
                now.opener = openerOf(target);
              }
            }),
          ),
        );

        const following = changes.pipe(
          Stream.tap(({ open }) => {
            const isClosing = now.open && !open;

            now.open = open;

            return isClosing ? giveBackLater : Effect.void;
          }),
        );

        return Stream.merge(remembering, following).pipe(Stream.drain);
      }),
    ),
);
