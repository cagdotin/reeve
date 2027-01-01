// @effect-diagnostics asyncFunction:off -- Vitest's global setup and startServer are Promise APIs.
import { NodeServices } from "@effect/platform-node";
import { startServer } from "@reeve/server";
import { Effect, FileSystem, Path } from "effect";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    reeveUrl: string;
  }
}

const PREFIX = "reeve-pages-home-";

const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return !(error instanceof Error && "code" in error && error.code === "ESRCH");
  }
};

const makeHome = Effect.fn("PageServer.makeHome")(function* makeHome() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.makeTempDirectory({ prefix: `${PREFIX}${process.pid}-` });
  const temp = path.dirname(home);
  for (const name of yield* fs.readDirectory(temp)) {
    const owner = name.startsWith(PREFIX)
      ? /^(?<pid>[1-9]\d*)-/u.exec(name.slice(PREFIX.length))?.groups?.pid
      : undefined;
    if (owner !== undefined && !isRunning(Number(owner))) {
      yield* fs.remove(path.join(temp, name), { recursive: true, force: true });
    }
  }
  return home;
});

const onDisk = <A, E>(use: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
  Effect.runPromise(use.pipe(Effect.provide(NodeServices.layer)));

export default async function setup(project: TestProject) {
  const home = await onDisk(makeHome());
  const server = await startServer({ home, port: 0 });
  project.provide("reeveUrl", server.url);
  return async () => {
    await server.close();
    await onDisk(FileSystem.FileSystem.use((fs) => fs.remove(home, { recursive: true })));
  };
}
