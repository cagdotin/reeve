import { afterEach, describe, expect, layer, vi } from "@effect/vitest";
import { Effect, FileSystem, Path, Schema } from "effect";
import { DatabaseSync } from "node:sqlite";
import { FailureBody, Served } from "./served.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

const readFailing = Effect.fnUntraced(function* readFailing(path: string) {
  const { send } = yield* Served;
  const log = vi.spyOn(console, "log");
  const response = yield* send("GET", path);
  const failure = yield* Schema.decodeUnknownEffect(FailureBody)(yield* response.json);
  return { status: response.status, ...failure, logged: log.mock.calls.flat().join("\n") };
});

describe("a 500", () => {
  layer(Served.layer)((it) => {
    it.effect("says which value of its answer the server could not write, and logs it", () =>
      Effect.gen(function* unwritableAnswer() {
        const { home, send } = yield* Served;
        const path = yield* Path.Path;
        yield* send("POST", "/api/books/~/accounts", { body: { name: "Checking", balance: 100 } });
        const book = new DatabaseSync(path.join(home, "books", "my-budget.sqlite"));
        book.exec("UPDATE transactions SET date = 20261399");
        book.close();

        const failure = yield* readFailing("/api/books/~/transactions");
        expect(failure.status).toBe(500);
        expect(failure._tag).toBe("StorageError");
        expect(failure.message).toContain(`["rows"][0]["date"]`);
        expect(failure.logged).toContain("GET /api/books/~/transactions answered 500");
        expect(failure.logged).toContain(`["rows"][0]["date"]`);
      }),
    );

    it.effect("logs a failure the operation reports itself", () =>
      Effect.gen(function* unreadableBook() {
        const { home } = yield* Served;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fs.makeDirectory(path.join(home, "books"), { recursive: true });
        yield* fs.writeFileString(path.join(home, "books", "broken.sqlite"), "not a database");

        const failure = yield* readFailing("/api/books/broken/accounts");
        expect(failure.status).toBe(500);
        expect(failure.message).toBe("Could not open the book broken: file is not a database");
        expect(failure.logged).toContain("GET /api/books/broken/accounts answered 500");
        expect(failure.logged).toContain("file is not a database");
      }),
    );
  });
});
