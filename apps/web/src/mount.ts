import { Effect, Layer, Option, Schema } from "effect";
import type { HttpClient } from "effect/http";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { DEFAULT_THEME } from "@reeve/ui/theme";
import { SwitchBook } from "#books/services/SwitchBook";
import type { Desktop } from "#desktop/services/Desktop";
import type { HostFeaturesSchema } from "#host/components/HostFeatures";
import type { Host } from "#host/services/Host";
import { Preferences } from "#preferences/services/Preferences";
import { Viewport } from "#shell/services/Viewport";
import { Look } from "#theme/services/Look";
import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";
import { startingProps } from "./start.ts";

const ROOT = "#root";

class MissingRoot extends Schema.TaggedError<MissingRoot, { readonly brand: unique symbol }>()(
  "MissingRoot",
  { selector: Schema.String },
) {
  override get message() {
    return `index.html has no ${this.selector} to draw reeve in`;
  }
}

interface Surroundings {
  readonly features: typeof HostFeaturesSchema.Type;
  readonly http: Layer.Layer<HttpClient.HttpClient>;
  readonly desktop: Layer.Layer<Desktop>;
  readonly host: Layer.Layer<Host>;
}

const page = { element: document.documentElement, root: document, selector: ":root" };

export const reeveIn = ({ desktop, features, host, http }: Surroundings) =>
  Layer.unwrap(
    Effect.gen(function* mountApp() {
      const root = Option.fromNullOr(document.querySelector<HTMLElement>(ROOT));
      if (Option.isNone(root)) {
        return yield* new MissingRoot({ selector: ROOT });
      }
      const props = yield* startingProps({ container: root.value, features });
      return BrowserHost.mount(App, props, root.value);
    }),
  ).pipe(
    Layer.provide(SwitchBook.layerBrowser),
    Layer.provide([
      BrowserRouter.layer({
        routes: AppRoute,
        base: AppRoute.base(),
        announce: false,
        focus: false,
        restore: false,
        scroll: false,
      }),
      http,
      Preferences.layerBrowser,
      desktop,
      host,
      Look.layerOn(page, DEFAULT_THEME),
      Viewport.layerWindow,
    ]),
  );
