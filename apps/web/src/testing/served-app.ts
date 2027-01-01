import type { OperationName } from "@reeve/contract/catalog";
import { createOperations } from "@reeve/contract/operations";
import type { Input, Output } from "@reeve/contract/operations";
import { Context, Effect, Layer, Option, Predicate, Ref, Schedule } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { Router } from "effect/ui";
import type { Mount } from "effect/ui";
import { HtmlMount } from "effect/ui/html";
import type { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import type { Locator, Play } from "effect/ui/testing";
import { assert, inject } from "vitest";
import { SwitchBook } from "#books/services/SwitchBook";
import { Desktop } from "#desktop/services/Desktop";
import { ON_ITS_OWN } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { Look } from "#theme/services/Look";
import { App } from "../App.ts";

declare module "vitest" {
  export interface ProvidedContext {
    reeveUrl: string;
  }
}

const url = inject("reeveUrl");

const LOOKS_WITHOUT_A_REQUEST = 3;

const isEventFeed = (type: string | undefined) => type?.startsWith("text/event-stream") === true;

const countingHttp = (waiting: Ref.Ref<number>) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* counting() {
      const http = yield* HttpClient.HttpClient;
      return http.pipe(
        HttpClient.mapRequest(HttpClientRequest.prependUrl(url)),
        HttpClient.transform((answer) =>
          Ref.update(waiting, (count) => count + 1).pipe(
            Effect.andThen(answer),
            Effect.tap(({ arrayBuffer, headers }) =>
              isEventFeed(headers["content-type"]) ? Effect.void : arrayBuffer,
            ),
            Effect.ensuring(Ref.update(waiting, (count) => count - 1)),
          ),
        ),
      );
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer));

const addressOf = (link: TestHost.TestNode) =>
  Predicate.isTagged(link, "Element") && link.attrs.href !== undefined
    ? link.attrs.href
    : assert.fail("the link has no address");

const openApp = Effect.fnUntraced(function* openApp(
  saved: Context.Context<Preferences>,
  address: string,
  { phone = false }: { readonly phone?: boolean } = {},
) {
  const waiting = yield* Ref.make(0);
  const services = yield* Layer.build(
    Layer.mergeAll(
      countingHttp(waiting),
      Layer.succeedContext(saved),
      Desktop.layerNone,
      Router.memory({ routes: AppRoute, url: address }),
      SwitchBook.layerBrowser.pipe(Layer.provide(Layer.succeedContext(saved))),
      Host.layerNone,
      Look.layerNone,
    ).pipe(Layer.provideMerge(TestHost.layer())),
  );
  const play = yield* HtmlPlay.make(App, {
    route: Option.getOrThrow(AppRoute.parse(address)),
    boot: {
      shell: "full",
      host: ON_ITS_OWN,
      theme: "system",
      systemDark: false,
      phone,
      windowWidth: phone ? 390 : 1440,
      historyIndex: 0,
      sidebarFolded: phone,
      paneWidth: null,
      launcherRecent: null,
    },
  }).pipe(Effect.provideContext(services));
  const settle = TestHost.settle.pipe(Effect.provideContext(services));
  const quiet = yield* Ref.make(0);
  const look = Effect.gen(function* look() {
    yield* settle;
    const isWaiting = (yield* Ref.get(waiting)) > 0;
    return yield* Ref.updateAndGet(quiet, (looks) => (isWaiting ? 0 : looks + 1));
  });
  const answered = Ref.set(quiet, 0).pipe(
    Effect.andThen(
      Effect.repeat(look, {
        schedule: Schedule.spaced("1 millis"),
        until: (looks) => looks >= LOOKS_WITHOUT_A_REQUEST,
      }),
    ),
    Effect.asVoid,
  );
  const { location, navigate } = Context.get(services, Router.Router);
  const acted = (act: Effect.Effect<void, Play.StepError>) => act.pipe(Effect.andThen(answered));
  yield* answered;
  return {
    root: play.root,
    expect: (on: Locator.Locator) => play.expect(on),
    expectMount: (mount: Mount.Any) => play.expectMount(mount),
    click: (on: Locator.Locator) => acted(play.click(on)),
    type: (on: Locator.Locator, text: string) => acted(play.type(on, text)),
    press: (key: string, held: Partial<Html.KeyPayload> = {}) => acted(play.press(key, held)),
    focus: (on: Locator.Locator) => acted(play.focus(on)),
    blur: (on: Locator.Locator) => acted(play.blur(on)),
    submit: (on: Locator.Locator) => acted(play.submit(on)),
    follow: (link: Locator.Locator) =>
      navigate(addressOf(play.root.get(link))).pipe(Effect.andThen(answered)),
    measure: (on: Locator.Locator, width: number) =>
      acted(play.mounted(on, HtmlMount.Size, { width, height: 800 })),
    url: () => location().url,
  };
});

export const newBook = Effect.gen(function* newBook() {
  const { id } = yield* Effect.promise(() =>
    createOperations(url).run("create_book", { name: "My Budget" }),
  );
  const operations = createOperations(url, id);
  const saved = yield* Layer.build(Preferences.layerMemory({ book: id }));
  return {
    run: <K extends OperationName>(name: K, input: Input<K>): Effect.Effect<Output<K>> =>
      Effect.promise(() => operations.run(name, input)),
    open: (address: string, on?: { readonly phone?: boolean }) => openApp(saved, address, on),
  };
});

export type ServedPage = Effect.Success<ReturnType<typeof openApp>>;

const coldStartBeforeTheFirstTestIsTimed = newBook.pipe(
  Effect.flatMap(({ open }) => open("/")),
  Effect.scoped,
);

await Effect.runPromise(coldStartBeforeTheFirstTestIsTimed);
