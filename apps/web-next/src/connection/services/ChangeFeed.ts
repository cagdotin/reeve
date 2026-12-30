import { Effect, Schema, Stream } from "effect";
import { UiSchema } from "effect/ui";
import { ReeveClient } from "#api/services/ReeveClient";

export const FeedEventSchema = UiSchema.TaggedEnum({
  Opened: {},
  Changed: { book: Schema.String },
  Lost: {},
});

export type FeedEvent = typeof FeedEventSchema.Type;

export const changeFeed: Stream.Stream<FeedEvent, never, ReeveClient> = Stream.unwrap(
  Effect.gen(function* openFeed() {
    const client = yield* ReeveClient;
    const events = yield* client.app.events();

    return events.pipe(
      Stream.map((event) =>
        event.event === "change"
          ? FeedEventSchema.Changed({ book: event.data.book })
          : FeedEventSchema.Opened(),
      ),
    );
  }),
).pipe(Stream.ignore, Stream.concat(Stream.make(FeedEventSchema.Lost())));
