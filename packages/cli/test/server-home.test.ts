import { NodeServices } from "@effect/platform-node";
import { connect } from "@reeve/client";
import { HomeTaken, startServer } from "@reeve/server";
import { expect, layer } from "@effect/vitest";
import { Cause, Effect, Exit, FileSystem, Path, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const Named = Schema.fromJsonString(Schema.Struct({ url: Schema.String }));

// oxlint-disable-next-line landmines/no-flake-masking-timeout -- These tests start a real server in its own process, which outlasts the 5 s default on a loaded machine.
const SERVER_START = { timeout: 20_000 };

const scratchHome = Effect.gen(function* scratchHome() {
  const files = yield* FileSystem.FileSystem;
  return yield* files.makeTempDirectoryScoped({ prefix: "reeve-home-" });
});

const serve = (home: string, port = 0) =>
  Effect.acquireRelease(
    Effect.promise(() => startServer({ home, port })),
    (started) => Effect.promise(() => started.close()),
  );

const whyNotServed = (home: string, port?: number) =>
  serve(home, port).pipe(
    Effect.exit,
    Effect.map((exit) => (Exit.isFailure(exit) ? Cause.squash(exit.cause) : null)),
  );

const namedServer = Effect.fnUntraced(function* namedServer(home: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* Schema.decodeEffect(Named)(
    yield* files.readFileString(path.join(home, "server.json")),
  );
});

const serveInAnotherProcess = Effect.fnUntraced(function* serveInAnotherProcess(home: string) {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make(process.execPath, [
      path.join(import.meta.dirname, "server-process.ts"),
      home,
    ]),
  );
  const url = yield* Stream.decodeText(handle.stdout).pipe(Stream.take(1), Stream.mkString);
  return { url, handle };
});

layer(NodeServices.layer)("a home has one server", (it) => {
  it.effect("refuses a second one and leaves the first as it was, until that one closes", () =>
    Effect.gen(function* refusesASecond() {
      const home = yield* scratchHome;
      yield* Effect.scoped(
        Effect.gen(function* whileOneRuns() {
          const { url } = yield* serve(home);
          expect(yield* whyNotServed(home)).toBeInstanceOf(HomeTaken);
          expect((yield* namedServer(home)).url).toBe(url);
        }),
      );
      const next = yield* serve(home);
      expect((yield* namedServer(home)).url).toBe(next.url);
    }),
  );

  it.effect("does not hold the home when it could not start", () =>
    Effect.gen(function* doesNotHoldTheHome() {
      const other = yield* serve(yield* scratchHome);
      const home = yield* scratchHome;
      const refused = yield* whyNotServed(home, Number(new URL(other.url).port));
      expect(refused).toHaveProperty("code", "EADDRINUSE");
      yield* serve(home);
    }),
  );

  it.effect(
    "is refused while another process serves the home, and starts once that one is killed",
    () =>
      Effect.gen(function* endsWithTheProcess() {
        const home = yield* scratchHome;
        const { url, handle } = yield* serveInAnotherProcess(home);
        expect(yield* whyNotServed(home)).toBeInstanceOf(HomeTaken);

        yield* handle.kill({ killSignal: "SIGKILL" });
        expect((yield* namedServer(home)).url, "the killed server's file stays").toBe(url);
        const { run } = yield* connect({ home });
        expect(yield* run("list_books", {}), "a client opens the books itself").toEqual([]);
        expect((yield* serve(home)).url).not.toBe(url);
      }),
    SERVER_START,
  );
});
