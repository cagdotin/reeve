import { Effect, Layer, Option, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { DEFAULT_THEME } from "@reeve/ui/theme";
import { SwitchBook } from "#books/services/SwitchBook";
import { Desktop } from "#desktop/services/Desktop";
import { ON_ITS_OWN } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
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

const mountApp = Effect.gen(function* mountApp() {
  const root = Option.fromNullOr(document.querySelector<HTMLElement>(ROOT));
  if (Option.isNone(root)) {
    return yield* new MissingRoot({ selector: ROOT });
  }
  const props = yield* startingProps({ container: root.value, features: ON_ITS_OWN });
  return BrowserHost.mount(App, props, root.value);
});

const page = { element: document.documentElement, root: document, selector: ":root" };

const Main = Layer.unwrap(mountApp).pipe(
  Layer.provide(SwitchBook.layerBrowser),
  Layer.provide([
    BrowserRouter.layer({
      routes: AppRoute,
      announce: false,
      focus: false,
      restore: false,
      scroll: false,
    }),
    FetchHttpClient.layer,
    Preferences.layerBrowser,
    Desktop.layerBrowser,
    Host.layerNone,
    Look.layerOn(page, DEFAULT_THEME),
    Viewport.layerWindow,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
