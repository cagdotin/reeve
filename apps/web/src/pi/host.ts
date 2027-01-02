import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { Host } from "#host/services/Host";
import type { Marks } from "#host/services/Host";
import type { PageView, ShellView } from "#host/view";
import type { ReeveHost, ReeveView } from "./reeve.d.ts";

interface Foot {
  place: HTMLElement | null;
}

interface Told {
  readonly page: PageView | null;
  readonly shell: ShellView | null;
}

const SETTLES = "50 millis";

const viewOf = ({ page, shell }: Told): ReeveView | null =>
  page === null || shell === null
    ? null
    : {
        book: shell.book,
        href: shell.href,
        page: shell.page,
        title: page.title,
        account: shell.account,
        selected: page.selected,
        pane: shell.pane,
        search: page.search,
        unsaved: shell.unsaved,
      };

export const waitingMarks = SubscriptionRef.make<Marks | null>(null);

export const waitingForm = SubscriptionRef.make<string | null>(null);

export const hostLayer = (
  { onAsk, onFoot, onView }: Pick<ReeveHost, "onFoot" | "onAsk" | "onView">,
  waiting: SubscriptionRef.SubscriptionRef<Marks | null>,
  forms: SubscriptionRef.SubscriptionRef<string | null>,
) =>
  Layer.effect(
    Host,
    Effect.gen(function* listeningHost() {
      const foot: Foot = { place: null };
      const told = yield* SubscriptionRef.make<Told>({ page: null, shell: null });
      yield* SubscriptionRef.changes(told).pipe(
        Stream.debounce(SETTLES),
        Stream.map(viewOf),
        Stream.filter((view) => view !== null),
        Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        Stream.runForEach((view) =>
          Effect.sync(() => {
            onView(view);
          }),
        ),
        Effect.forkScoped,
      );
      return {
        offerFoot: Effect.fn("Host.offerFoot")((place: HTMLElement) =>
          Effect.sync(() => {
            foot.place = place;
            onFoot?.(place);
          }),
        ),
        withdrawFoot: Effect.fn("Host.withdrawFoot")((place: HTMLElement) =>
          Effect.sync(() => {
            if (foot.place === place) {
              foot.place = null;
              onFoot?.(null);
            }
          }),
        ),
        startOver: Effect.void,
        ask: Effect.fn("Host.ask")((text: string | null) =>
          Effect.sync(() => {
            onAsk({ text });
          }),
        ),
        tellPage: Effect.fn("Host.tellPage")((page: PageView) =>
          SubscriptionRef.update(told, (all) => ({ ...all, page })),
        ),
        tellShell: Effect.fn("Host.tellShell")((shell: ShellView) =>
          SubscriptionRef.update(told, (all) => ({ ...all, shell })),
        ),
        forms: SubscriptionRef.changes(forms),
        marks: SubscriptionRef.changes(waiting).pipe(
          Stream.filter((marks) => marks !== null),
          Stream.tap(() => SubscriptionRef.set(waiting, null)),
        ),
      };
    }),
  );
