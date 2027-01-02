import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";
import { CopyText } from "@reeve/web/copy-text";
import { LandingPage } from "./landing-page.ts";
import { PageRoute } from "./routes.ts";
import { SwitchTheme } from "./switch-theme.ts";

const RenderedState = Schema.fromJsonString(
  Schema.Struct({
    "/LandingPage": Schema.Unknown,
    "~deferred": Schema.Array(Schema.String),
    "~query": Schema.Unknown,
    "~static": Schema.Boolean,
  }),
);

const wakeThePage = Effect.gen(function* wakeThePage() {
  const container = yield* Effect.fromNullishOr(document.querySelector("#app"));
  const rendered = yield* Effect.fromNullishOr(document.querySelector("#state"));
  const state = yield* Schema.decodeEffect(RenderedState)(rendered.textContent);
  return HtmlHydrate.hydrate(LandingPage, Router.props(PageRoute), container, state);
});

Layer.unwrap(wakeThePage).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: PageRoute, base: import.meta.env.BASE_URL }),
    CopyText.layerBrowser,
    SwitchTheme.layerBrowser,
  ]),
  Layer.launch,
  Effect.runFork,
);
