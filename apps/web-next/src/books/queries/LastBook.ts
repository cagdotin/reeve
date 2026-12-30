import { Book } from "@reeve/contract";
import { Effect } from "effect";
import { Query } from "effect/ui";
import { BookData } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { ReeveClient } from "#api/services/ReeveClient";
import { Preferences } from "#preferences/services/Preferences";
import { BookUnavailable } from "../services/BookUnavailable.ts";

export class LastBook extends Query.Service<LastBook>()("books/LastBook", {
  args: {},
  success: Book,
  error: BookUnavailable,
  staleTime: "Infinity",
  tags: [BookData],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* lastBook() {
      const client = yield* ReeveClient;
      const { get, set } = yield* Preferences;

      const open = (book: string) =>
        client.operations
          .get_book({ params: { book } })
          .pipe(
            Effect.mapError(
              (problem) => new BookUnavailable({ ...describeFailure(problem), cause: problem }),
            ),
          );

      return () =>
        Effect.gen(function* openLast() {
          const remembered = yield* get("book");

          if (remembered === null) {
            return yield* open("~");
          }

          return yield* open(remembered).pipe(
            Effect.catchTag("BookUnavailable", (problem) =>
              problem.reachedServer
                ? set("book", null).pipe(Effect.andThen(open("~")))
                : Effect.fail(problem),
            ),
          );
        });
    }),
  );
}
