import { Effect, Stream } from "effect";
import { Mount, Router } from "effect/ui";
import { nextFrame } from "#shell/services/next-frame";

const headingAt = (page: HTMLElement, hash: string) =>
  page.querySelector(`#${CSS.escape(hash.slice(1))}`);

export const FollowHash = Mount.makeStream("FollowHash", {}, (page: HTMLElement) =>
  Stream.unwrap(
    Effect.gen(function* followHash() {
      const router = yield* Router.Router;
      return router.changes.pipe(
        Stream.filter(({ action, hash }) => hash.length > 1 && action !== "pop"),
        Stream.tap(({ hash }) =>
          nextFrame.pipe(
            Effect.andThen(
              Effect.sync(() => {
                headingAt(page, hash)?.scrollIntoView();
              }),
            ),
          ),
        ),
        Stream.drain,
      );
    }),
  ),
);
