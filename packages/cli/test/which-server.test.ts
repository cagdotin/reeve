import { NodeServices } from "@effect/platform-node";
import { connect } from "@reeve/client";
import { CONTRACT, VERSION } from "@reeve/engine";
import { expect, layer } from "@effect/vitest";
import { Deferred, Effect, Fiber, FileSystem, Path, Predicate } from "effect";
import { TestClock } from "effect/testing";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- what a client must refuse is a bare HTTP server that hangs, hangs up or answers as something else.
import { createServer } from "node:http";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the listener type of that same bare HTTP server.
import type { RequestListener } from "node:http";

const THEIRS = [{ id: "theirs", name: "Theirs", file: "/theirs.sqlite" }];

const NO_PROCESS = 2 ** 30;

const listening = (listener: RequestListener) =>
  Effect.acquireRelease(
    Effect.callback<ReturnType<typeof createServer>>((resume) => {
      const server = createServer(listener);
      server.listen(0, "127.0.0.1", () => {
        resume(Effect.succeed(server));
      });
    }),
    (server) =>
      Effect.sync(() => {
        server.closeAllConnections();
        server.close();
      }),
  ).pipe(
    Effect.map((server) => {
      const address = server.address();
      return `http://127.0.0.1:${Predicate.isObject(address) ? address.port : 0}`;
    }),
  );

const asReeve: RequestListener = (request, response) => {
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify(
      request.url === "/api/health"
        ? { version: VERSION, contract: CONTRACT, capabilities: { operations: true } }
        : THEIRS,
    ),
  );
};

const homeNaming = Effect.fnUntraced(function* homeNaming() {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* files.makeTempDirectoryScoped({ prefix: "reeve-which-" });
  const file = path.join(home, "server.json");
  const { run } = yield* connect({ home });
  return {
    listBooks: run("list_books", {}),
    createBook: run("create_book", { name: "Ours" }),
    name: (url: string, pid = process.pid) =>
      files.writeFileString(file, JSON.stringify({ url, pid, version: VERSION })),
    forget: files.remove(file),
    opened: files.exists(path.join(home, "books")),
  };
});

layer(NodeServices.layer)("which books a client uses", (it) => {
  it.effect("follows a server that starts and stops while it is connected", () =>
    Effect.gen(function* followsAServer() {
      const home = yield* homeNaming();
      yield* home.createBook;
      expect(yield* home.listBooks).toMatchObject([{ name: "Ours" }]);
      yield* home.name(yield* listening(asReeve));
      expect(yield* home.listBooks).toEqual(THEIRS);
      yield* home.forget;
      expect(yield* home.listBooks).toMatchObject([{ name: "Ours" }]);
    }),
  );

  it.effect("opens them itself when the named process is gone, whatever has its port now", () =>
    Effect.gen(function* opensThemItself() {
      const home = yield* homeNaming();
      yield* home.name(yield* listening(asReeve), NO_PROCESS);
      expect(yield* home.listBooks).toEqual([]);
    }),
  );

  it.effect("opens them itself when nothing listens where the server was", () =>
    Effect.gen(function* opensWhenRefused() {
      const home = yield* homeNaming();
      yield* home.name(yield* Effect.scoped(listening(asReeve)));
      expect(yield* home.listBooks).toEqual([]);
    }),
  );

  it.effect("refuses a server that hangs, and does not write behind it", () =>
    Effect.gen(function* refusesAHangingServer() {
      const home = yield* homeNaming();
      const asked = yield* Deferred.make<undefined>();
      yield* home.name(
        yield* listening(() => {
          Deferred.doneUnsafe(asked, Effect.undefined);
        }),
      );
      const refused = yield* Effect.forkChild(home.createBook.pipe(Effect.asVoid, Effect.flip));
      yield* Deferred.await(asked);
      yield* TestClock.adjust("2 seconds");
      const error = yield* Fiber.join(refused);
      expect(error._tag).toBe("ServerUnavailable");
      expect(error.message).toContain("does not answer within 2 s");
      expect(yield* home.opened).toBe(false);
    }),
  );

  const others: readonly (readonly [string, RequestListener])[] = [
    [
      "answers with a page",
      (_request, response) => {
        response.end("<!doctype html><title>Something else</title>");
      },
    ],
    [
      "answers with other JSON",
      (_request, response) => {
        response.end(JSON.stringify({ status: "up" }));
      },
    ],
    [
      "answers as reeve but with an error",
      (request, response) => {
        response.statusCode = request.url === "/api/health" ? 503 : 200;
        asReeve(request, response);
      },
    ],
    [
      "hangs up",
      (request) => {
        request.socket.destroy();
      },
    ],
  ];

  it.effect.each(others)("refuses a server that %s, and does not open the books", ([, listener]) =>
    Effect.gen(function* refusesAnotherServer() {
      const home = yield* homeNaming();
      yield* home.name(yield* listening(listener));
      expect((yield* home.listBooks.pipe(Effect.asVoid, Effect.flip))._tag).toBe(
        "ServerUnavailable",
      );
      expect(yield* home.opened).toBe(false);
    }),
  );
});
