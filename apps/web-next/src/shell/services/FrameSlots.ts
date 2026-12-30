import { Context, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect";
import type { View } from "effect/ui";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

export const SlotSchema = Schema.Literals([
  "title",
  "context",
  "actions",
  "alerts",
  "layer",
  "pane",
  "pane-alerts",
]);

export type Slot = typeof SlotSchema.Type;

type Places = ReadonlyMap<Slot, HTMLElement>;

export interface FrameSlotsService {
  readonly offer: (slot: Slot, place: HTMLElement) => Effect.Effect<void>;
  readonly withdraw: (slot: Slot, place: HTMLElement) => Effect.Effect<void>;
  readonly placeOf: (slot: Slot) => Stream.Stream<HTMLElement | undefined>;
}

export class FrameSlots extends Context.Service<FrameSlots, FrameSlotsService>()(
  "@reeve/web-next/shell/services/FrameSlots",
) {
  static readonly layer = Layer.effect(
    FrameSlots,
    Effect.gen(function* frameSlots() {
      const places = yield* SubscriptionRef.make<Places>(new Map());

      return {
        offer: Effect.fnUntraced(function* offer(slot, place) {
          yield* SubscriptionRef.update(places, (all) => new Map(all).set(slot, place));
        }),
        withdraw: Effect.fnUntraced(function* withdraw(slot, place) {
          yield* SubscriptionRef.update(places, (all) => {
            const next = new Map(all);

            if (next.get(slot) === place) {
              next.delete(slot);
            }

            return next;
          });
        }),
        placeOf: (slot) =>
          SubscriptionRef.changes(places).pipe(
            Stream.map((all) => all.get(slot)),
            Stream.changes,
          ),
      };
    }),
  );
}

export const OfferSlot = Mount.makeStream(
  "OfferSlot",
  { args: { slot: SlotSchema } },
  (place: HTMLElement, { slot }) =>
    Stream.fromEffectDrain(
      Effect.gen(function* offerSlot() {
        const slots = yield* FrameSlots;

        yield* Effect.acquireRelease(slots.offer(slot, place), () => slots.withdraw(slot, place));
      }),
    ),
);

export const FillSlot = Mount.makeStream(
  "FillSlot",
  { args: { slot: SlotSchema } },
  (holder: HTMLElement, { slot }) =>
    Stream.unwrap(
      Effect.gen(function* fillSlot() {
        const slots = yield* FrameSlots;
        const content = holder.firstElementChild;

        if (content === null) {
          return Stream.empty;
        }

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            content.remove();
          }),
        );

        return slots.placeOf(slot).pipe(
          Stream.tap((place) =>
            Effect.sync(() => {
              (place ?? holder).append(content);
            }),
          ),
          Stream.drain,
        );
      }),
    ),
);

export const SlotOutlet = <M>(h: Html.H<M>, slot: Slot) => h.div.onMount(OfferSlot({ slot }));

export const InSlot = <M, R>(h: Html.H<M>, slot: Slot, content: View.Content<M, R>, key?: string) =>
  h.div
    .key(`${slot}-${key ?? "slot"}`)
    .class("hidden")
    .onMount(FillSlot({ slot }))
    .children(content);
