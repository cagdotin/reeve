import { Duration, Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import {
  cameOnline,
  ConnectionStateSchema,
  FIRST_CONNECTION,
  lost,
  opened,
  retried,
  statusOf,
  waitBeforeRetry,
  wentOffline,
} from "../connection.ts";
import { changeFeed, FeedEventSchema } from "../services/ChangeFeed.ts";
import { RefreshBook } from "../services/RefreshBook.ts";

export const ConnectionMessage = UiSchema.TaggedEnum({
  HeardFeed: { event: FeedEventSchema },
  ChangedNetwork: { online: Schema.Boolean },
  CompletedWait: {},
  RequestedRetry: {},
});

export const Connection = Html.component({
  name: "Connection",
  props: Schema.Struct({ book: Schema.String }),
  model: ConnectionStateSchema,
  message: ConnectionMessage,
  shares: {
    value: ({ model }) => ({ status: statusOf(model) }),
    receives: ["RequestedRetry"],
  },
  restore: false,
}).make({
  init: () => FIRST_CONNECTION,
  update: {
    HeardFeed: ($, { event }) =>
      FeedEventSchema.match(event, {
        Opened: () => {
          const next = opened($.model);

          return statusOf($.model) === "connecting"
            ? $.set(next).run(RefreshBook.make())
            : $.set(next);
        },
        Changed: ({ book }) => (book === $.props.book ? $.run(RefreshBook.make()) : $.model),
        Lost: () => $.set(lost($.model)),
      }),
    ChangedNetwork: ($, { online }) => $.set(online ? cameOnline($.model) : wentOffline($.model)),
    CompletedWait: ($) => $.set(retried($.model)),
    RequestedRetry: ($) => $.set(retried($.model)),
  },
  subscriptions: ({ model }) => {
    const wait = waitBeforeRetry(model);

    return [
      HtmlSubscription.onConnectivity((online) => ConnectionMessage.ChangedNetwork({ online })),
      wait === null
        ? Subscription.make("change-feed", model.run, () =>
            changeFeed.pipe(Stream.map((event) => ConnectionMessage.HeardFeed({ event }))),
          )
        : Subscription.make("retry", [Duration.toMillis(wait), model.run], ([millis]) =>
            Stream.fromEffect(
              Effect.sleep(millis).pipe(Effect.as(ConnectionMessage.CompletedWait())),
            ),
          ),
    ];
  },
});
