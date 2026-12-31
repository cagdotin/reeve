import { findServer } from "@reeve/client";
import { isRunning, readServerInfo } from "@reeve/engine";
import {
  Clock,
  Duration,
  Effect,
  Fiber,
  Option,
  Predicate,
  Result,
  Schedule,
  Schema,
} from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the server child reports that it listens over Node IPC, which effect/process does not carry.
import { spawn } from "node:child_process";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the type of the child spawned above.
import type { ChildProcess } from "node:child_process";
import { NoServer, isNoServer } from "./no-server.ts";
import { PATIENCE, answersHealth, untilAnswers, untilSilent } from "./silence.ts";
import type { Patience } from "./silence.ts";

const Listening = Schema.Struct({ listening: Schema.String });

const ChildMessageSchema = Schema.Union([
  Listening,
  Schema.Struct({ failed: Schema.String, message: Schema.String }),
]).annotate({ description: "What the server child in `server.ts` tells the app once." });

export type ChildMessage = typeof ChildMessageSchema.Type;

const decodeChildMessage = Schema.decodeUnknownOption(ChildMessageSchema);

export interface Problem {
  readonly title: string;
  readonly detail: string;
  readonly retry: "Try Again" | "Restart Server" | null;
}

type Server =
  | { readonly kind: "attached"; readonly url: string; readonly pid: number }
  | { readonly kind: "child"; readonly url: string; readonly child: ChildProcess };

class SpawnFailed extends Schema.TaggedError<SpawnFailed, { readonly brand: unique symbol }>()(
  "SpawnFailed",
  { reason: Schema.String, inUse: Schema.Boolean },
) {
  override get message(): string {
    return this.reason;
  }
}

interface BackendOptions {
  readonly home: string;
  readonly port: number;
  readonly webDir: string;
  readonly binary: string;
  readonly script: string;
  readonly patience?: Patience;
  readonly stopWithin?: Duration.Duration;
  readonly onServer: (url: string) => Effect.Effect<void>;
  readonly onProblem: (problem: Problem) => Effect.Effect<boolean>;
}

const READY_TIMEOUT = Duration.seconds(20);

const STOP_TIMEOUT = Duration.seconds(5);

const ATTACHED_POLL = Duration.seconds(1);

const HEALTHY_MS = 30_000;

const RESTARTS = 5;

const FIRST_DELAY_MS = 500;

const LOG_LINES = 20;

const locate = (home: string) =>
  findServer(home).pipe(
    Effect.catchTags({
      ServerMismatch: (error) =>
        Effect.fail(
          new NoServer({
            title: "Another version of reeve is running",
            detail: `The reeve server at ${error.url} is version ${error.version}, and this app is ${error.expected}. Stop that server, or start it again from this version, then try again.`,
          }),
        ),
      ServerUnavailable: (error) =>
        Effect.fail(
          new NoServer({ title: "The reeve server does not respond", detail: error.message }),
        ),
      StorageError: (error) =>
        Effect.fail(
          new NoServer({
            title: "reeve cannot read server.json",
            detail: `${error.message}: ${String(error.cause)}`,
          }),
        ),
    }),
    Effect.map(Option.map(({ url, pid }): Server => ({ kind: "attached", url, pid }))),
  );

const notAnswering = (server: Server, patience: Patience): Problem => {
  const minutes = Duration.toMinutes(patience.every) * patience.misses;
  const silent = `has not answered for ${minutes} minutes. It may be busy: a long job, such as applying rules to many transactions, keeps it from answering. This page goes away as soon as it answers.`;
  return server.kind === "child"
    ? {
        title: "The reeve server does not answer",
        detail: `It ${silent} Restarting the server ends the job it is doing, and that job's changes are not saved.`,
        retry: "Restart Server",
      }
    : {
        title: "The reeve server does not answer",
        detail: `The server at ${server.url} (pid ${server.pid}) ${silent} This app did not start it and does not stop it. If it is stuck, stop it yourself: the app then starts its own.`,
        retry: null,
      };
};

const stillNames = (home: string, server: { readonly url: string; readonly pid: number }) =>
  readServerInfo(home).pipe(
    Effect.map(Option.exists((info) => info.url === server.url && info.pid === server.pid)),
    Effect.orElseSucceed(() => true),
  );

const cannotStart = (reason: string) =>
  new NoServer({
    title: "The reeve server cannot be started",
    detail: `The system did not run it: ${reason}. If reeve was moved, updated or deleted while it was open, quit it and open it again.`,
  });

const hasExited = (child: ChildProcess) =>
  child.pid === undefined || child.exitCode !== null || child.signalCode !== null;

const exitOf = (child: ChildProcess) =>
  Effect.callback((resume: (exited: Effect.Effect<void>) => void) => {
    if (hasExited(child)) {
      resume(Effect.void);
      return Effect.void;
    }
    const exited = () => {
      resume(Effect.void);
    };
    child.once("exit", exited);
    return Effect.sync(() => {
      child.off("exit", exited);
    });
  });

const terminate = Effect.fnUntraced(function* terminate(
  child: ChildProcess,
  stopWithin: Duration.Duration,
) {
  if (hasExited(child)) {
    return;
  }
  child.kill("SIGTERM");
  const forceful = yield* Effect.sleep(stopWithin).pipe(
    Effect.andThen(Effect.sync(() => child.kill("SIGKILL"))),
    Effect.forkDetach,
  );
  yield* exitOf(child);
  yield* Fiber.interrupt(forceful);
});

const listeningUrl = (child: ChildProcess) =>
  Effect.callback<string, SpawnFailed | NoServer>((resume) => {
    const exited = (code: number | null, signal: string | null) => {
      resume(
        new SpawnFailed({
          reason: `stopped before it listened (${signal ?? `exit ${code}`})`,
          inUse: false,
        }),
      );
    };

    const told = (sent: Parameters<typeof decodeChildMessage>[0]) => {
      const message = Option.getOrElse(decodeChildMessage(sent), () => ({
        failed: "",
        message: `sent a message this app cannot read (${JSON.stringify(sent)})`,
      }));

      resume(
        "listening" in message
          ? Effect.succeed(message.listening)
          : new SpawnFailed({ reason: message.message, inUse: message.failed === "EADDRINUSE" }),
      );
    };
    const neverRan = (error: Error) => {
      resume(cannotStart(error.message));
    };
    child.once("error", neverRan);
    child.once("exit", exited);
    child.once("message", told);
    return Effect.sync(() => {
      child.off("error", neverRan);
      child.off("exit", exited);
      child.off("message", told);
    });
  }).pipe(
    Effect.timeoutOrElse({
      duration: READY_TIMEOUT,
      orElse: () =>
        new SpawnFailed({
          reason: `did not listen within ${Duration.toSeconds(READY_TIMEOUT)} s`,
          inUse: false,
        }),
    }),
    Effect.tapError(() => Effect.sync(() => child.kill("SIGKILL"))),
  );

const NO_FAILURES = 0;

export const runBackend = Effect.fn("Desktop.runBackend")(function* runBackend(
  options: BackendOptions,
) {
  let { port } = options;
  const { patience = PATIENCE, stopWithin = STOP_TIMEOUT } = options;
  const log: string[] = [];
  const remember = (chunk: Buffer) => {
    log.push(...chunk.toString().trimEnd().split("\n"));
    log.splice(0, Math.max(0, log.length - LOG_LINES));
  };

  const start = (listenOn: number) => {
    const child = spawn(options.binary, [options.script], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        REEVE_HOME: options.home,
        REEVE_PORT: String(listenOn),
        REEVE_WEB_DIR: options.webDir,
      },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    child.on("error", (error) => {
      log.push(error.message);
    });
    child.stdout?.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      process.stderr.write(chunk);
      remember(chunk);
    });
    return child;
  };

  const spawnChild = Effect.fnUntraced(function* spawnChild(listenOn: number) {
    const child = yield* Effect.acquireRelease(
      Effect.try({
        try: () => start(listenOn),
        catch: (error) => cannotStart(Predicate.isError(error) ? error.message : String(error)),
      }),
      (spawned) => terminate(spawned, stopWithin),
    );
    const url = yield* listeningUrl(child);
    port = Number(new URL(url).port);
    return { kind: "child", url, child } satisfies Server;
  });

  const connect = Effect.gen(function* connect() {
    const found = yield* locate(options.home);
    if (Option.isSome(found)) {
      return found.value;
    }
    return yield* spawnChild(port).pipe(
      Effect.catchIf(
        (error) => !isNoServer(error) && error.inUse,
        () =>
          locate(options.home).pipe(
            Effect.flatMap(
              Option.match({
                onNone: (): ReturnType<typeof spawnChild> => spawnChild(0),
                onSome: Effect.succeed,
              }),
            ),
          ),
      ),
    );
  }).pipe(
    Effect.catchDefect((defect) =>
      Effect.fail(new SpawnFailed({ reason: String(defect), inUse: false })),
    ),
  );

  const lost = (server: Server) =>
    server.kind === "child"
      ? exitOf(server.child)
      : Effect.suspend(() =>
          isRunning(server.pid) ? stillNames(options.home, server) : Effect.succeed(false),
        ).pipe(
          Effect.repeat({ schedule: Schedule.spaced(ATTACHED_POLL), while: (alive) => alive }),
          Effect.asVoid,
        );

  const keepsStopping = (reason: string): Problem => ({
    title: "The reeve server keeps stopping",
    detail: [`It ${reason}.`, ...log.slice(-8)].join("\n"),
    retry: "Try Again",
  });

  const askToRetry = (problem: Problem) =>
    options
      .onProblem(problem)
      .pipe(Effect.map((retry) => (retry ? Option.some(NO_FAILURES) : Option.none<number>())));

  const retryLater = (failures: number, reason: string) =>
    failures < RESTARTS
      ? Effect.sleep(Duration.millis(FIRST_DELAY_MS * 2 ** (failures - 1))).pipe(
          Effect.as(Option.some(failures)),
        )
      : askToRetry(keepsStopping(reason));

  const givenUp = Effect.fnUntraced(function* givenUp(server: Server) {
    const answers = answersHealth(server.url);
    while (true) {
      yield* untilSilent(answers, patience);
      const decided = yield* Effect.raceFirst(
        askToRetry(notAnswering(server, patience)).pipe(Effect.asSome),
        untilAnswers(answers, patience).pipe(Effect.as(Option.none())),
      );
      if (Option.isSome(decided)) {
        return decided.value;
      }
      yield* options.onServer(server.url);
    }
  });

  const serveOnce = Effect.fnUntraced(function* serveOnce(failures: number) {
    const started = yield* Clock.currentTimeMillis;
    const connected = yield* Effect.result(connect);
    if (Result.isFailure(connected)) {
      const { failure } = connected;
      return yield* isNoServer(failure)
        ? askToRetry({ title: failure.title, detail: failure.detail, retry: "Try Again" })
        : retryLater(failures + 1, failure.message);
    }
    const server = connected.success;
    yield* options.onServer(server.url);
    const decided = yield* Effect.raceFirst(
      lost(server).pipe(Effect.as(Option.none())),
      givenUp(server).pipe(Effect.asSome),
    );
    if (Option.isSome(decided)) {
      return decided.value;
    }
    if (server.kind === "attached") {
      return Option.some(failures);
    }
    const finished = yield* Clock.currentTimeMillis;
    return yield* retryLater(
      finished - started >= HEALTHY_MS ? 1 : failures + 1,
      `stopped ${RESTARTS} times in a row`,
    );
  }, Effect.scoped);
  let failures: Option.Option<number> = Option.some(NO_FAILURES);
  while (Option.isSome(failures)) {
    failures = yield* serveOnce(failures.value);
  }
});
