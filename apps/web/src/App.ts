import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Empty } from "@reeve/ui/empty";
import { Icon } from "@reeve/ui/icon";
import { RefreshCw, ServerOff } from "@reeve/ui/icons";
import { Spinner } from "@reeve/ui/spinner";
import { ToasterRelay, ToastProvider, Toasts } from "@reeve/ui/toasts";
import { accountsToRetry } from "#accounts/bank";
import { FetchFromBank } from "#accounts/services/FetchFromBank";
import { LastBook } from "#books/queries/LastBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { HostFeatures } from "#host/components/HostFeatures";
import { DesktopWindow } from "#desktop/components/DesktopWindow";
import { Screen } from "#shell/components/Screen";
import { Shell } from "#shell/components/Shell";
import { arrivalAt, ArrivalSchema } from "#shell/place";
import { Theme } from "#theme/components/Theme";
import { appLayer } from "./app-layer.ts";
import { BootSchema } from "./boot.ts";
import type { Boot } from "./boot.ts";
import { replaceWith } from "./navigation.ts";
import { AppRoute, movedTo } from "./routes.ts";

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute, arrival: ArrivalSchema },
  ClickedRetry: {},
  ClickedToastAction: { toast: Schema.String },
});

const dragArea = <M>(h: Html.H<M>) =>
  h.div
    .class("fixed inset-x-0 top-0 hidden h-10 app-drag desktop-mac:block")
    .attr("aria-hidden", "true");

const opening = <M>(h: Html.H<M>) =>
  h.div
    .key("opening")
    .class("flex h-(--window-height) items-center justify-center")
    .children(dragArea(h), Spinner(h));

const unreachable = <M>(h: Html.H<M>, reason: string, retry: M) =>
  h.div
    .key("unreachable")
    .class("flex h-(--window-height) flex-col")
    .children(
      dragArea(h),
      Empty(h, {
        icon: ServerOff,
        title: "Can't reach reeve",
        description: reason,
        children: [
          Button(h, { variant: "outline" })
            .on("click", retry)
            .children(Icon(h, RefreshCw), "Retry"),
        ],
      }),
    );

const AppInside = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, boot: BootSchema }),
  model: Schema.Struct({ route: AppRoute, arrival: ArrivalSchema }),
  message: AppMessage,
  reads: { theme: Theme },
  queries: { book: { query: LastBook, args: () => ({}) } },
}).make({
  init: ($) => {
    const { boot, route } = $.props;
    const moved = movedTo(route);
    const model = {
      route,
      arrival: arrivalAt(route, { action: "initial", index: boot.historyIndex }),
    };
    return moved === null ? model : $.set(model).run(replaceWith(moved));
  },
  update: {
    ChangedRoute: ($, { arrival, route }) => $.evolve({ arrival, route }),
    ClickedRetry: ($) => $.run(RefreshBook.make()),
    ClickedToastAction: ($, { toast }) => {
      const accounts = accountsToRetry(toast);
      const book = Option.getOrNull(AsyncResult.value($.queries.book));
      return accounts === null || book === null
        ? $.model
        : $.run(FetchFromBank.make({ book: book.id, accounts, force: true }));
    },
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route, location) =>
      AppMessage.ChangedRoute({ route, arrival: arrivalAt(route, location) }),
    ),
  ],
  head: ({ reads }) => {
    const { pageColor, shown } = reads.theme;
    return [
      HtmlHead.htmlClass(shown === "dark" ? "dark" : ""),
      HtmlHead.meta({ name: "theme-color", content: pageColor }),
    ];
  },
  view: (h, model) =>
    ToastProvider(h, {
      props: { limit: 3, swipeDirections: ["right", "down"] },
      view: (toasts) =>
        h.div.class("contents").children(
          DesktopWindow(h, {}),
          Option.match(AsyncResult.value(h.queries.book), {
            onSome: (book) =>
              Shell(h, {
                key: book.id,
                props: {
                  book,
                  route: model.route,
                  arrival: model.arrival,
                  boot: h.props.boot,
                },
              }),
            onNone: () =>
              Option.match(AsyncResult.error(h.queries.book), {
                onNone: () => opening(h),
                onSome: ({ message, reachedServer }) =>
                  unreachable(
                    h,
                    reachedServer
                      ? message
                      : "Make sure the reeve server is running, then try again.",
                    AppMessage.ClickedRetry(),
                  ),
              }),
          }),
          ToasterRelay(h, {}),
          Toasts(h, toasts, (toast) =>
            accountsToRetry(toast) === null
              ? null
              : {
                  label: "Sync anyway",
                  message: AppMessage.ClickedToastAction({ toast }),
                },
          ),
        ),
    }),
});

interface AppProps {
  readonly boot: Boot;
}

export const App = AppInside.pipe(
  Component.provide([
    {
      provider: Theme,
      props: ({ boot }: AppProps) => ({
        initial: boot.theme,
        initialSystemDark: boot.systemDark,
        initialShell: boot.shell,
      }),
    },
    { provider: HostFeatures, props: ({ boot }: AppProps) => ({ given: boot.host }) },
    { provider: Screen, props: ({ boot }: AppProps) => ({ initialPhone: boot.phone }) },
    appLayer,
  ]),
);
