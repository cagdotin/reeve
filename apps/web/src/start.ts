import { Effect } from "effect";
import { Router } from "effect/ui";
import type { HostFeaturesSchema } from "#host/components/HostFeatures";
import { Preferences } from "#preferences/services/Preferences";
import { DARK_QUERY, PHONE_QUERY, Viewport } from "#shell/services/Viewport";
import { Look } from "#theme/services/Look";
import { isThemeChoice } from "#theme/theme";
import type { Boot } from "./boot.ts";
import { AppRoute } from "./routes.ts";
import goo from "./shell/segments-goo.svg?raw";

const FOLDS_BELOW = 1024;

interface Start {
  readonly container: HTMLElement;
  readonly features: typeof HostFeaturesSchema.Type;
}

const drawGoo = (container: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const holder = document.createElement("template");
      holder.innerHTML = goo;
      const filter = holder.content.firstElementChild;
      if (filter !== null) {
        container.before(filter);
      }
      return filter;
    }),
    (filter) =>
      Effect.sync(() => {
        filter?.remove();
      }),
  );

export const startingProps = Effect.fn("Start.startingProps")(function* startingProps({
  container,
  features,
}: Start) {
  const { get } = yield* Preferences;
  const { matches, width } = yield* Viewport;
  const { worn } = yield* Look;
  const router = yield* Router.Router;
  yield* drawGoo(container);
  const theme = features.theme ? null : yield* get("theme");
  const folded = yield* get("sidebarCollapsed");
  const windowWidth = yield* width;
  const boot: Boot = {
    theme: isThemeChoice(theme) ? theme : "system",
    systemDark: yield* matches(DARK_QUERY),
    phone: yield* matches(PHONE_QUERY),
    windowWidth,
    historyIndex: router.location().index,
    sidebarFolded: folded === null ? windowWidth < FOLDS_BELOW : folded === "1",
    paneWidth: yield* get("paneWidth"),
    launcherRecent: yield* get("launcherRecent"),
    shell: (yield* worn).style?.shell ?? "full",
    host: features,
  };
  const { route } = yield* Router.props(AppRoute);
  return { boot, route };
});
