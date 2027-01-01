// @effect-diagnostics asyncFunction:off -- Vitest's global setup and startServer are Promise APIs.
import { NodeServices } from "@effect/platform-node";
import { startServer } from "@reeve/server";
import { Effect, FileSystem } from "effect";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    reeveUrl: string;
  }
}

const onDisk = <A, E>(use: (fs: FileSystem.FileSystem) => Effect.Effect<A, E>) =>
  Effect.runPromise(FileSystem.FileSystem.use(use).pipe(Effect.provide(NodeServices.layer)));

export default async function setup(project: TestProject) {
  const home = await onDisk((fs) => fs.makeTempDirectory({ prefix: "reeve-pages-home-" }));
  const server = await startServer({ home, port: 0 });
  project.provide("reeveUrl", server.url);
  return async () => {
    await server.close();
    await onDisk((fs) => fs.remove(home, { recursive: true }));
  };
}
