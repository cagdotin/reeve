// @effect-diagnostics nodeBuiltinImport:off -- Pi runs this facet in Node.
import { reportError } from "@earendil-works/pi-roam/v1";
import type { Context } from "@earendil-works/pi-roam/v1";
import { spawn } from "node:child_process";

export interface ServerProblem {
  readonly title: string;
  readonly detail: string;
  readonly retry: string | null;
}

export type Told = { readonly url: string } | { readonly problem: ServerProblem };

export interface Supervisor {
  readonly retry: () => void;
  readonly ended: Promise<unknown>;
}

export const startSupervisor = (
  script: string,
  told: (message: Told) => void,
  ctx: Context,
): Supervisor => {
  const child = spawn(process.execPath, [script], {
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  const ended = Promise.withResolvers<number | null>();
  const stop = () => {
    if (child.connected) {
      child.disconnect();
    }
  };
  child.stderr?.on("data", (chunk: Buffer) => {
    reportError("cagin.reeve: reeve's server wrote", chunk.toString(), ctx);
  });
  child.on("message", (message: Told) => {
    told(message);
  });
  child.once("error", ended.reject);
  child.once("exit", (code, signal) => {
    ctx.abortSignal?.removeEventListener("abort", stop);
    ended.resolve(code);
    if (ctx.abortSignal?.aborted !== true) {
      reportError("cagin.reeve: reeve's supervisor stopped", `${signal ?? code}`, ctx);
    }
  });
  ctx.abortSignal?.addEventListener("abort", stop, { once: true });
  return {
    retry: () => {
      child.send("retry");
    },
    ended: ended.promise,
  };
};
