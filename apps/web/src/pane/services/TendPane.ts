import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { answerKeys } from "#shell/services/listen";
import { nextFrame } from "#shell/services/next-frame";

const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

const REMEMBERED_OPENERS = 8;

const wrapTab = (pane: HTMLElement, event: KeyboardEvent) => {
  const stops = [...pane.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (stop) => stop.offsetParent !== null,
  );

  const active = document.activeElement;
  const edge = event.shiftKey ? stops[0] : stops.at(-1);
  const across = event.shiftKey ? stops.at(-1) : stops[0];
  const strayed = event.shiftKey && !stops.some((stop) => stop === active);

  if (across === undefined || active === edge || strayed) {
    event.preventDefault();
    across?.focus();
  }
};

const FRAMES_UNTIL_FILLED = 10;

const isResizeHandle = (element: Element | null) => element?.getAttribute("role") === "separator";

const enter = (pane: HTMLElement, framesLeft = FRAMES_UNTIL_FILLED): Effect.Effect<void> =>
  Effect.suspend(() => {
    const title = pane.querySelector<HTMLElement>("[data-slot=pane-title]");

    if (title === null) {
      return framesLeft === 0
        ? Effect.void
        : nextFrame.pipe(Effect.andThen(enter(pane, framesLeft - 1)));
    }

    const first = pane.querySelector<HTMLElement>("[autofocus]") ?? title;

    return Effect.sync(() => {
      const active = document.activeElement;

      if (!pane.contains(active) && !isResizeHandle(active)) {
        first.focus({ preventScroll: true });
      }
    });
  });

const leave = (pane: HTMLElement, openers: readonly HTMLElement[]) => {
  const active = document.activeElement;
  const opener = openers.findLast((each) => each.isConnected && !pane.contains(each));

  if (active === null || active === document.body || pane.contains(active)) {
    opener?.focus({ preventScroll: true });
  }
};

export const TendPane = Mount.makeStream(
  "TendPane",
  { args: { opened: Schema.Finite, open: Schema.Boolean, covering: Schema.Boolean } },
  (pane: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* tendPane() {
        const now = { ...first };
        const openers: HTMLElement[] = [];

        const remembering = Stream.fromEventListener<FocusEvent>(document, "focusin").pipe(
          Stream.tap(({ target }) =>
            Effect.sync(() => {
              if (target instanceof HTMLElement && !pane.contains(target)) {
                openers.push(target);
                openers.splice(0, openers.length - REMEMBERED_OPENERS);
              }
            }),
          ),
        );

        yield* answerKeys(pane, (event) => {
          if (event.key === "Tab" && now.open && now.covering) {
            wrapTab(pane, event);
          }
        });

        const following = changes.pipe(
          Stream.switchMap((next) => {
            const { open, opened } = now;
            Object.assign(now, next);

            if (open && !next.open) {
              return Stream.fromEffectDrain(
                Effect.sync(() => {
                  leave(pane, openers);
                }),
              );
            }

            return next.open && (!open || next.opened !== opened)
              ? Stream.fromEffectDrain(enter(pane))
              : Stream.empty;
          }),
        );

        return Stream.merge(Stream.drain(remembering), following);
      }),
    ),
);
