import { NodeServices } from "@effect/platform-node";
import { findServer } from "@reeve/client";
import { readServerInfo } from "@reeve/engine";
import { Effect, Option } from "effect";
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

export type ChildMessage =
  | { readonly listening: string }
  | { readonly failed: string; readonly message: string };

export interface Problem {
  readonly title: string;
  readonly detail: string;
}

type Server =
  | { readonly kind: "attached"; readonly url: string; readonly pid: number }
  | { readonly kind: "child"; readonly url: string; readonly child: ChildProcess };

class SpawnFailed extends Error {
  readonly inUse: boolean;
  constructor(message: string, inUse: boolean) {
    super(message);
    this.inUse = inUse;
  }
}

export interface BackendOptions {
  readonly home: string;
  readonly port: number;
  readonly webDir: string;
  readonly script: string;
  readonly onServer: (url: string) => void;
  readonly onProblem: (problem: Problem) => Promise<boolean>;
}

const READY_TIMEOUT_MS = 20_000;

const STOP_TIMEOUT_MS = 5000;

const ATTACHED_POLL_MS = 1000;

const HEALTHY_MS = 30_000;

const RESTARTS = 5;

const FIRST_DELAY_MS = 500;

const LOG_LINES = 20;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const locate = (home: string): Promise<{ url: string; pid: number } | null | Problem> =>
  Effect.runPromise(
    findServer(home).pipe(
      Effect.map(Option.getOrNull),
      Effect.catchTags({
        ServerMismatch: (error) =>
          Effect.succeed<Problem>({
            title: "Another version of reeve is running",
            detail: `The reeve server at ${error.url} is version ${error.version}, and this app is ${error.expected}. Stop that server, or start it again from this version, then try again.`,
          }),
        ServerUnavailable: (error) =>
          Effect.succeed<Problem>({
            title: "The reeve server does not respond",
            detail: error.message,
          }),
        StorageError: (error) =>
          Effect.succeed<Problem>({
            title: "reeve cannot read server.json",
            detail: `${error.message}: ${String(error.cause)}`,
          }),
      }),
      Effect.provide(NodeServices.layer),
    ),
  );

const names = (home: string, server: { readonly url: string; readonly pid: number }) =>
  Effect.runPromise(
    readServerInfo(home).pipe(
      Effect.map(
        Option.match({
          onNone: () => false,
          onSome: (info) => info.url === server.url && info.pid === server.pid,
        }),
      ),
      Effect.orElseSucceed(() => true),
      Effect.provide(NodeServices.layer),
    ),
  );

const isProblem = (value: unknown): value is Problem =>
  typeof value === "object" && value !== null && "title" in value;

export const startBackend = (options: BackendOptions) => {
  let stopping = false;
  let owned: ChildProcess | undefined;
  let { port } = options;
  const log: string[] = [];

  const remember = (chunk: Buffer) => {
    log.push(...chunk.toString().trimEnd().split("\n"));
    log.splice(0, Math.max(0, log.length - LOG_LINES));
  };

  const spawnChild = (listenOn: number): Promise<Server> =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [options.script], {
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          REEVE_HOME: options.home,
          REEVE_PORT: String(listenOn),
          REEVE_WEB_DIR: options.webDir,
        },
        stdio: ["ignore", "pipe", "pipe", "ipc"],
      });

      owned = child;
      child.once("exit", () => {
        if (owned === child) {
          owned = undefined;
        }
      });
      child.stdout?.on("data", (chunk: Buffer) => process.stdout.write(chunk));
      child.stderr?.on("data", (chunk: Buffer) => {
        process.stderr.write(chunk);
        remember(chunk);
      });

      const timeout = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new SpawnFailed(`did not listen within ${READY_TIMEOUT_MS / 1000} s`, false));
      }, READY_TIMEOUT_MS);

      const exited = (code: number | null, signal: string | null) => {
        clearTimeout(timeout);
        reject(new SpawnFailed(`stopped before it listened (${signal ?? `exit ${code}`})`, false));
      };

      child.once("exit", exited);
      child.once("message", (message: ChildMessage) => {
        clearTimeout(timeout);
        child.off("exit", exited);

        if ("listening" in message) {
          port = Number(new URL(message.listening).port);
          resolve({ kind: "child", url: message.listening, child });
        } else {
          child.kill("SIGKILL");
          reject(new SpawnFailed(message.message, message.failed === "EADDRINUSE"));
        }
      });
    });

  const connect = async (): Promise<Server | Problem | undefined> => {
    const found = await locate(options.home);

    if (stopping) {
      return undefined;
    }

    if (isProblem(found)) {
      return found;
    }

    if (found !== null) {
      return { kind: "attached", ...found };
    }

    try {
      return await spawnChild(port);
    } catch (error) {
      if (!(error instanceof SpawnFailed && error.inUse)) {
        throw error;
      }

      const again = await locate(options.home);

      if (stopping) {
        return undefined;
      }

      if (isProblem(again)) {
        return again;
      }

      if (again !== null) {
        return { kind: "attached", ...again };
      }

      return await spawnChild(0);
    }
  };

  const lost = async (server: Server) => {
    if (server.kind === "child") {
      const { child } = server;

      if (child.exitCode === null && child.signalCode === null) {
        await new Promise((resolve) => child.once("exit", resolve));
      }

      return;
    }

    while (!stopping && isRunning(server.pid) && (await names(options.home, server))) {
      await sleep(ATTACHED_POLL_MS);
    }
  };

  const keepsStopping = (reason: string): Problem => ({
    title: "The reeve server keeps stopping",
    detail: [`It ${reason}.`, ...log.slice(-8)].join("\n"),
  });

  const run = async (): Promise<boolean> => {
    let failures = 0;

    while (!stopping) {
      let found: Server | Problem | undefined;
      const started = Date.now();

      try {
        found = await connect();
      } catch (error) {
        found = keepsStopping(error instanceof SpawnFailed ? error.message : String(error));
        failures++;

        if (failures < RESTARTS && !stopping) {
          await sleep(FIRST_DELAY_MS * 2 ** (failures - 1));
          continue;
        }
      }

      if (found === undefined || stopping) {
        break;
      }

      if (isProblem(found)) {
        failures = 0;

        if (!(await options.onProblem(found))) {
          return false;
        }

        continue;
      }

      options.onServer(found.url);
      await lost(found);

      if (stopping) {
        break;
      }

      if (found.kind === "attached") {
        continue;
      }

      failures = Date.now() - started >= HEALTHY_MS ? 1 : failures + 1;

      if (failures >= RESTARTS) {
        failures = 0;

        if (!(await options.onProblem(keepsStopping(`stopped ${RESTARTS} times in a row`)))) {
          return false;
        }

        continue;
      }

      await sleep(FIRST_DELAY_MS * 2 ** (failures - 1));
    }

    return true;
  };

  return {
    running: run(),
    stop: async () => {
      stopping = true;
      const child = owned;

      if (child === undefined) {
        return;
      }

      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      const timeout = setTimeout(() => child.kill("SIGKILL"), STOP_TIMEOUT_MS);
      await exited;
      clearTimeout(timeout);
    },
  };
};
