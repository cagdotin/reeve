import { Layer } from "effect";
import type { HttpClient } from "effect/http";
import { Component, Router } from "effect/ui";
import { TestHost } from "effect/ui/testing";
import { BankSync } from "#accounts/components/BankSync";
import { OpenBook } from "#books/components/OpenBook";
import { SwitchBook } from "#books/services/SwitchBook";
import { Connection } from "#connection/components/Connection";
import { HostFeatures, ON_ITS_OWN } from "#host/components/HostFeatures";
import { Host } from "#host/services/Host";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import { Overlays } from "#shell/components/Overlays";
import { Trail } from "#shell/components/Trail";
import { Look } from "#theme/services/Look";
import { Theme } from "#theme/components/Theme";
import { appLayer } from "../app-layer.ts";
import { book } from "./fixtures.ts";
import { refusingHttp } from "./refusing-server.ts";

const themed = { initial: "system", initialSystemDark: false, initialShell: "full" } as const;

const start = { href: "/", path: "/", index: 0, pushed: true };

export const appOver = (http: Layer.Layer<HttpClient.HttpClient>) =>
  Layer.mergeAll(appLayer, SwitchBook.layerBrowser).pipe(
    Layer.provideMerge(Layer.mergeAll(Host.layerNone, Look.layerNone)),
    Layer.provide(Preferences.layerMemory()),
    Layer.provide(http),
  );

export const app = appOver(refusingHttp);

export const shellProviders = [
  { provider: HostFeatures, props: () => ({ given: ON_ITS_OWN }) },
  { provider: OpenBook, props: () => ({ book }) },
  { provider: Connection, props: () => ({ book: book.id }) },
  { provider: Theme, props: () => themed },
  { provider: Trail, props: () => ({ start }) },
  Overlays,
  BankSync,
  Pane,
] as const;

export const inShell = Component.provide(shellProviders);

export const bareHostAt = (url: string) =>
  Layer.mergeAll(Preferences.layerMemory(), Router.memory({ routes: AppRoute, url })).pipe(
    Layer.provideMerge(TestHost.layer()),
  );

export const hostAt = (url: string) => app.pipe(Layer.provideMerge(bareHostAt(url)));
