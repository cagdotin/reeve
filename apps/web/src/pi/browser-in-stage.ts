import { Effect, Layer, Schema } from "effect";
import { HtmlSubscription } from "effect/ui/html";
import { DARK_QUERY, PHONE_QUERY, Viewport } from "#shell/services/Viewport";
import type { Stage } from "./stage.ts";

const KEYBOARD: ReadonlySet<string> = new Set(["keydown", "keyup"]);

const isHostsSearchKey = Schema.is(
  Schema.Union([
    Schema.Struct({ key: Schema.Literals(["k", "K"]), meta: Schema.Literal(true) }),
    Schema.Struct({ key: Schema.Literals(["k", "K"]), ctrl: Schema.Literal(true) }),
  ]),
);

const readingOf = (stage: Stage, query: string): (() => boolean) | null => {
  if (query === PHONE_QUERY) {
    return stage.isPhone;
  }
  return query === DARK_QUERY ? stage.isDark : null;
};

export const viewportOn = (stage: Stage) =>
  Layer.succeed(Viewport, {
    width: Effect.sync(stage.width),
    matches: Effect.fn("Viewport.matches")((query: string) =>
      Effect.sync(() => readingOf(stage, query)?.() ?? globalThis.matchMedia(query).matches),
    ),
  });

const mediaOn = (stage: Stage) =>
  Layer.effect(
    HtmlSubscription.MediaQueries,
    HtmlSubscription.MediaQueries.pipe(
      Effect.map((browser) => ({
        matches: (query: string) => readingOf(stage, query)?.() ?? browser.matches(query),
        listen: (query: string, listener: (matches: boolean) => void) => {
          const read = readingOf(stage, query);
          if (read === null) {
            return browser.listen(query, listener);
          }
          const last = { matches: read() };
          return stage.onChange(() => {
            const matches = read();
            if (matches !== last.matches) {
              last.matches = matches;
              listener(matches);
            }
          });
        },
      })),
    ),
  );

const keysOn = (stage: Stage) =>
  Layer.effect(
    HtmlSubscription.GlobalEvents,
    HtmlSubscription.GlobalEvents.pipe(
      Effect.map((browser): HtmlSubscription.GlobalEvents => ({
        listen: (target, event, options, listener) =>
          browser.listen(target, event, options, (payload, preventDefault) => {
            const isKey = KEYBOARD.has(event) && options.custom !== true;
            if (!isKey || (stage.hasFocus() && !isHostsSearchKey(payload))) {
              listener(payload, preventDefault);
            }
          }),
      })),
    ),
  );

export const browserOn = (stage: Stage) => Layer.merge(mediaOn(stage), keysOn(stage));
