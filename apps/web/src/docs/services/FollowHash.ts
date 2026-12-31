import { Effect, Stream } from "effect";
import { Mount, Router } from "effect/ui";
import { nextFrame } from "#shell/services/next-frame";

const headingAt = (hash: string) => document.querySelector(`#${CSS.escape(hash.slice(1))}`);

export const FollowHash = Mount.makeStream("FollowHash", {}, (_page: HTMLElement) =>
  Stream.unwrap(
    Effect.gen(function* followHash() {
      const router = yield* Router.Router;

      return router.changes.pipe(
        Stream.filter(({ action, hash }) => hash.length > 1 && action !== "pop"),
        Stream.tap(({ hash }) =>
          nextFrame.pipe(
            Effect.andThen(
              Effect.sync(() => {
                headingAt(hash)?.scrollIntoView();
              }),
            ),
          ),
        ),
        Stream.drain,
      );
    }),
  ),
);
