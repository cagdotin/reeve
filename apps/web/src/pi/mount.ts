import { Deferred, Effect, Fiber, Layer, SubscriptionRef } from "effect";
import { FetchHttpClient } from "effect/http";
import { Component, Router } from "effect/ui";
import { BrowserHost } from "effect/ui/html";
import { SwitchBook } from "#books/services/SwitchBook";
import { Desktop } from "#desktop/services/Desktop";
import { Preferences } from "#preferences/services/Preferences";
import { Look } from "#theme/services/Look";
import { App } from "../App.ts";
import { startingProps } from "../start.ts";
import { addressOf } from "./address.ts";
import { browserOn, viewportOn } from "./browser-in-stage.ts";
import { hostLayer, waitingForm, waitingMarks } from "./host.ts";
import type * as Seam from "./reeve.d.ts";
import { routerOn } from "./router.ts";
import { screenOf } from "./screen/screen.ts";
import { stageIn } from "./stage.ts";

const IN_PI = {
  steward: true,
  theme: true,
  searchKey: true,
  watches: true,
  elsewhere: true,
  noInlineStyles: true,
  demo: false,
} as const;

interface Controls {
  readonly router: Router.Router;
  readonly look: typeof Look.Service;
}

export const mountReeve: typeof Seam.mountReeve = (element, host) => {
  const stage = stageIn(element, host.scheme);
  const address = addressOf(host.path, host);
  const marks = Effect.runSync(waitingMarks);
  const forms = Effect.runSync(waitingForm);
  const now = { unsaved: false };
  const controls = Deferred.makeUnsafe<Controls>();
  const services = Layer.mergeAll(
    routerOn(address.history, stage.shadow),
    FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, host.fetch))),
    Preferences.layerBrowser,
    Desktop.layerNone,
    hostLayer(
      {
        onAsk: host.onAsk,
        onFoot: (place) => {
          host.onFoot?.(place);
        },
        onView: (view) => {
          now.unsaved = view.unsaved;
          host.onView(view);
        },
      },
      marks,
      forms,
    ),
    Look.layerOn({ element: stage.box, root: stage.shadow, selector: ".reeve" }, host.theme),
    viewportOn(stage),
  );

  const reeve = Layer.unwrap(
    Effect.gen(function* mountInPi() {
      const props = yield* startingProps({ container: stage.root, features: IN_PI });
      yield* Deferred.succeed(controls, { router: yield* Router.Router, look: yield* Look });
      return BrowserHost.mount(App.pipe(Component.provide(browserOn(stage))), props, stage.root, {
        head: false,
      });
    }),
  ).pipe(Layer.provide(SwitchBook.layerInPlace), Layer.provide(services));

  const running = Layer.launch(reeve).pipe(Effect.runFork);

  const control = (act: (controls: Controls) => Effect.Effect<void>) => {
    Deferred.await(controls).pipe(Effect.flatMap(act), Effect.runFork);
  };

  const screen = screenOf(stage.box, {
    unsaved: () => now.unsaved,
    openForm: (form) => SubscriptionRef.set(forms, form),
  });

  return {
    look: screen.look,
    point: screen.point,
    fill: (fill) => screen.fill(fill).pipe(Effect.runPromise),
    navigate: (href, { replace } = {}) => {
      control(({ router }) =>
        SubscriptionRef.set(marks, null).pipe(
          Effect.andThen(
            Effect.sync(() => {
              address.follow(href, replace, (to, replacing) =>
                Effect.runSync(router.navigate(to, { replace: replacing })),
              );
            }),
          ),
        ),
      );
    },
    select: (ids) => {
      control(() => SubscriptionRef.set(marks, { ids }));
    },
    setTheme: (theme, scheme) => {
      control(({ look }) =>
        look.paint(theme).pipe(
          Effect.andThen(
            Effect.sync(() => {
              stage.wear(scheme);
            }),
          ),
        ),
      );
    },
    close: () =>
      Fiber.interrupt(running).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            stage.remove();
          }),
        ),
        Effect.asVoid,
        Effect.runPromise,
      ),
  };
};
