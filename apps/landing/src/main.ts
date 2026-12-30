import { Effect, Layer, Schema } from "effect";
import { HtmlHydrate } from "effect/ui/html";
import { Island } from "#islands/Island";
import { ISLAND_NAMES } from "#islands/names";
import type { IslandName } from "#islands/names";
import { revealOnScroll } from "#motion/reveal";

const decodeStates = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Unknown))),
);

class MissingPart extends Schema.TaggedError<MissingPart, { readonly brand: unique symbol }>()(
  "MissingPart",
  { selector: Schema.String },
) {
  override get message() {
    return `The prerendered page has no ${this.selector}. Fix: build the page again with \`pnpm --filter @reeve/landing build\`.`;
  }
}

const find = Effect.fnUntraced(function* find(selector: string) {
  const part = document.querySelector(selector);

  return part ?? (yield* new MissingPart({ selector }));
});

const hydrateIslands = Effect.gen(function* hydrateIslands() {
  const states = yield* decodeStates((yield* find("#state")).textContent);

  const hydrate = Effect.fnUntraced(function* hydrateIsland(name: IslandName) {
    const container = yield* find(`[data-island="${name}"]`);

    return HtmlHydrate.hydrate(Island, { name }, container, states[name] ?? {});
  });

  return Layer.mergeAll(
    Layer.empty,
    ...(yield* Effect.all(ISLAND_NAMES.map(hydrate))),
    Layer.effectDiscard(Effect.forkScoped(revealOnScroll())),
  );
});

Layer.launch(Layer.unwrap(hydrateIslands)).pipe(Effect.runFork);
