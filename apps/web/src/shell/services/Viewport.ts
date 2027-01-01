import { Context, Effect, Layer } from "effect";

export const PHONE_QUERY = "(max-width: 767px)";

export const DARK_QUERY = "(prefers-color-scheme: dark)";

interface ViewportService {
  readonly width: Effect.Effect<number>;
  readonly matches: (query: string) => Effect.Effect<boolean>;
}

export class Viewport extends Context.Service<Viewport, ViewportService>()(
  "@reeve/web/shell/services/Viewport",
) {
  static readonly layerWindow = Layer.succeed(Viewport, {
    width: Effect.sync(() => globalThis.innerWidth),
    matches: Effect.fn("Viewport.matches")((query: string) =>
      Effect.sync(() => globalThis.matchMedia(query).matches),
    ),
  });
}
