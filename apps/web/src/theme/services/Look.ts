import { Context, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { DEFAULT_THEME, styleAttributes, themeSheet } from "@reeve/ui/theme";
import type { ThemeConfig } from "@reeve/ui/theme";

export interface Surface {
  readonly element: HTMLElement;
  readonly root: DocumentOrShadowRoot;
  readonly selector: string;
}

interface Painted {
  readonly theme: ThemeConfig;
  readonly revision: number;
}

interface Worn {
  sheet: CSSStyleSheet | null;
}

interface LookService {
  readonly paint: (theme: ThemeConfig) => Effect.Effect<void>;
  readonly worn: Effect.Effect<ThemeConfig>;
  readonly painted: Stream.Stream<Painted>;
  readonly token: (name: string) => Effect.Effect<string>;
}

const start: Painted = { theme: DEFAULT_THEME, revision: 0 };

const unseen = () => Effect.void;

const unnamed = () => Effect.succeed("");

export class Look extends Context.Service<Look, LookService>()("@reeve/web/theme/services/Look") {
  static readonly layerOn = (surface: Surface, theme: ThemeConfig) =>
    Layer.effect(
      Look,
      Effect.gen(function* lookOn() {
        const state = yield* SubscriptionRef.make(start);
        const mine: Worn = { sheet: null };
        const wear = (next: CSSStyleSheet | null) => {
          const others = surface.root.adoptedStyleSheets.filter((each) => each !== mine.sheet);
          surface.root.adoptedStyleSheets = next === null ? others : [...others, next];
          mine.sheet = next;
        };
        const paint = Effect.fn("Look.paint")(function* paint(next: ThemeConfig) {
          yield* Effect.sync(() => {
            wear(themeSheet(next, surface.selector));
            for (const [name, value] of Object.entries(styleAttributes(next))) {
              surface.element.setAttribute(name, value);
            }
          });
          yield* SubscriptionRef.update(state, ({ revision }) => ({
            theme: next,
            revision: revision + 1,
          }));
        });
        yield* Effect.acquireRelease(paint(theme), () =>
          Effect.sync(() => {
            wear(null);
          }),
        );
        return {
          paint,
          worn: SubscriptionRef.get(state).pipe(Effect.map(({ theme: now }) => now)),
          painted: SubscriptionRef.changes(state),
          token: Effect.fn("Look.token")((name: string) =>
            Effect.sync(() => getComputedStyle(surface.element).getPropertyValue(name).trim()),
          ),
        };
      }),
    );

  static readonly layerNone = Layer.succeed(Look, {
    paint: unseen,
    worn: Effect.succeed(DEFAULT_THEME),
    painted: Stream.empty,
    token: unnamed,
  });
}
