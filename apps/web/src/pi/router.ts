import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { AppRoute } from "#routes";

const MOST_OFTEN = "200 millis";

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

const linkOf = (event: Event) =>
  event.composedPath().find((node) => node instanceof HTMLAnchorElement);

const followedBy = (event: MouseEvent): string | null => {
  const link = linkOf(event);
  if (event.defaultPrevented || event.button > 1 || link?.href === undefined) {
    return null;
  }
  const { hash, origin, pathname, search } = new URL(link.href);
  const staysHere = origin === globalThis.location.origin && link.target !== "_blank";
  return staysHere && !link.hasAttribute("download") ? `${pathname}${search}${hash}` : null;
};

const followLinks = Effect.fnUntraced(function* followLinks(shadow: ShadowRoot) {
  const { navigate } = yield* Router.Router;
  const signal = yield* Effect.abortSignal;
  const run = Effect.runSyncWith(yield* Effect.context());
  for (const type of ["click", "auxclick"] as const) {
    shadow.addEventListener(
      type,
      (event) => {
        const href = event instanceof MouseEvent ? followedBy(event) : null;
        if (href !== null) {
          event.preventDefault();
          run(navigate(href));
        }
      },
      { signal },
    );
  }
});

export const routerOn = (history: Router.History, shadow: ShadowRoot) =>
  Layer.effectDiscard(followLinks(shadow)).pipe(
    Layer.provideMerge(
      Router.make({
        routes: AppRoute,
        history,
        restore: false,
        onBlocked: (blocked) => {
          if (blocked) {
            globalThis.addEventListener("beforeunload", warn);
          } else {
            globalThis.removeEventListener("beforeunload", warn);
          }
        },
        throttle: {
          interval: MOST_OFTEN,
          flushOn: (flush) => {
            globalThis.addEventListener("pagehide", flush);
            return () => {
              globalThis.removeEventListener("pagehide", flush);
            };
          },
        },
      }),
    ),
  );
