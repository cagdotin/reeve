import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { Desktop } from "#desktop/services/Desktop";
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
} as const;

const host = Layer.mergeAll(
  refusingHttp,
  Desktop.layerNone,
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: "/reports?page=d1" }),
).pipe(Layer.provideMerge(TestHost.layer()));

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
