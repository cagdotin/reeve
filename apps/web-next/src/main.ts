import { Effect, Layer, Option, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { Desktop } from "#desktop/services/Desktop";
import { Preferences } from "#preferences/services/Preferences";
import { PHONE_QUERY } from "#shell/components/Screen";
import { isThemeChoice } from "#theme/theme";
import { App } from "./App.ts";
import type { Boot } from "./boot.ts";
import { AppRoute } from "./routes.ts";

const ROOT = "#root";

const FOLDS_BELOW = 1024;

class MissingRoot extends Schema.TaggedError<MissingRoot, { readonly brand: unique symbol }>()(
  "MissingRoot",
  { selector: Schema.String },
) {
  override get message() {
    return `index.html has no ${this.selector} to draw reeve in`;
  }
}

const readBoot = Effect.gen(function* readBoot() {
  const { get } = yield* Preferences;
  const router = yield* Router.Router;
  const theme = yield* get("theme");
  const folded = yield* get("sidebarCollapsed");
  const { innerWidth } = globalThis;

  return {
    theme: isThemeChoice(theme) ? theme : "system",
    systemDark: globalThis.matchMedia("(prefers-color-scheme: dark)").matches,
    phone: globalThis.matchMedia(PHONE_QUERY).matches,
    windowWidth: innerWidth,
    historyIndex: router.location().index,
    sidebarFolded: folded === null ? innerWidth < FOLDS_BELOW : folded === "1",
    paneWidth: yield* get("paneWidth"),
    launcherRecent: yield* get("launcherRecent"),
  } satisfies Boot;
});

const mountApp = Effect.gen(function* mountApp() {
  const root = Option.fromNullOr(document.querySelector<HTMLElement>(ROOT));

  if (Option.isNone(root)) {
    return yield* new MissingRoot({ selector: ROOT });
  }

  const boot = yield* readBoot;
  const { route } = yield* Router.props(AppRoute);

  return BrowserHost.mount(App, { boot, route }, root.value);
});

const Main = Layer.unwrap(mountApp).pipe(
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
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
