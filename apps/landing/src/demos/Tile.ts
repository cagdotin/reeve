import { Effect, Schema, Stream } from "effect";
import { Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlMount, HtmlSubscription } from "effect/ui/html";
import { FEATURES, TileNameSchema } from "#demos/features";
import { STILL } from "#motion/reveal";

const TOUCH = "(hover: none)";

const TileMessage = UiSchema.TaggedEnum({
  ChangedHover: { hovered: Schema.Boolean },
  ChangedOnScreen: { onScreen: Schema.Boolean },
  ChangedTouch: { touch: Schema.Boolean },
  ChangedStill: { still: Schema.Boolean },
  EndedFrame: {},
});

const TileModel = Schema.Struct({
  step: Schema.Finite,
  hovered: Schema.Boolean,
  onScreen: Schema.Boolean,
  touch: Schema.Boolean,
  still: Schema.Boolean,
});

type Watched = Omit<typeof TileModel.Type, "step">;

const isPlaying = ({ hovered, onScreen, still, touch }: Watched) =>
  !still && (hovered || (touch && onScreen));

export const Tile = Html.component({
  name: "Tile",
  props: Schema.Struct({ name: TileNameSchema }),
  model: TileModel,
  message: TileMessage,
}).make({
  init: ($) => ({
    step: FEATURES[$.props.name].script.stop(0),
    hovered: false,
    onScreen: false,
    touch: false,
    still: false,
  }),
  update: ($, message) => {
    const { script } = FEATURES[$.props.name];

    const watch = (change: Partial<Watched>) => {
      const next = { ...$.model, ...change };
      const playing = isPlaying(next);

      if (playing === isPlaying($.model)) {
        return next;
      }

      return { ...next, step: playing ? script.start(next.step) : script.stop(next.step) };
    };

    return TileMessage.match(message, {
      ChangedHover: ({ hovered }) => watch({ hovered }),
      ChangedOnScreen: ({ onScreen }) => watch({ onScreen }),
      ChangedTouch: ({ touch }) => watch({ touch }),
      ChangedStill: ({ still }) => watch({ still }),
      EndedFrame: () => ({ ...$.model, step: ($.model.step + 1) % script.waits.length }),
    });
  },
  subscriptions: ({ model, props }) => [
    HtmlSubscription.onMediaQuery(TOUCH, (touch) => TileMessage.ChangedTouch({ touch })),
    HtmlSubscription.onMediaQuery(STILL, (still) => TileMessage.ChangedStill({ still })),
    ...(isPlaying(model)
      ? [
          Subscription.make("frame", [props.name, model.step], ([, step]) =>
            Stream.fromEffect(
              Effect.as(
                Effect.sleep(FEATURES[props.name].script.waits[step] ?? 0),
                TileMessage.EndedFrame(),
              ),
            ),
          ),
        ]
      : []),
  ],
  view: (h, model) => {
    const { Demo, description, title } = FEATURES[h.props.name];

    return h.article
      .class(
        "group relative flex h-full flex-col overflow-hidden rounded-3xl border bg-card transition-[border-color,box-shadow] duration-200 hover:border-foreground/12 hover:shadow-md/5",
      )
      .on("pointerenter", ({ pointerType }) =>
        pointerType === "mouse" ? TileMessage.ChangedHover({ hovered: true }) : undefined,
      )
      .on("pointerleave", TileMessage.ChangedHover({ hovered: false }))
      .onMount(
        HtmlMount.OnScreen({ threshold: 0.7 }).pipe(
          Mount.map((onScreen) => TileMessage.ChangedOnScreen({ onScreen })),
        ),
      )
      .children(
        h.div
          .class(
            "relative m-2 mb-0 h-56 overflow-hidden rounded-2xl border border-foreground/5 bg-muted",
          )
          .children(Demo(h, { step: model.step, playing: isPlaying(model) })),
        h.div
          .class("flex flex-1 flex-col p-6 pt-5")
          .children(
            h.h3.class("font-semibold text-lg tracking-tight").children(title),
            h.p
              .class("mt-1 text-pretty text-muted-foreground text-sm leading-relaxed")
              .children(description),
          ),
      );
  },
});
