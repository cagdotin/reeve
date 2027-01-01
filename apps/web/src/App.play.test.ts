import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { Desktop } from "#desktop/services/Desktop";
import { SwitchBook } from "#books/services/SwitchBook";
import { ON_ITS_OWN } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
import { Look } from "#theme/services/Look";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { refusingHttp } from "#testing/refusing-server";
import { App } from "./App.ts";

const boot = {
  theme: "system",
  systemDark: false,
  phone: false,
  windowWidth: 1440,
  historyIndex: 0,
  sidebarFolded: false,
  paneWidth: null,
  launcherRecent: null,
  shell: "full",
  host: ON_ITS_OWN,
} as const;

const given = Layer.mergeAll(
  Host.layerNone,
  Look.layerNone,
  refusingHttp,
  Desktop.layerNone,
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: "/reports?page=d1" }),
);

const host = SwitchBook.layerBrowser.pipe(
  Layer.provideMerge(given),
  Layer.provideMerge(TestHost.layer()),
);

layer(host, { buildPerTest: true })("the app", (it) => {
  it.effect("starting on an old dashboard address replaces it with that dashboard", () =>
    Effect.gen(function* redirects() {
      const router = yield* Router.Router;
      const { route } = yield* Router.props(AppRoute);
      yield* HtmlPlay.make(App, { route, boot });
      const { index, url } = router.location();
      assert.deepStrictEqual({ index, url }, { index: 0, url: "/?dashboard=d1" });
    }),
  );
});
