// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { contribute, event, method, nullable, sleep, str, until } from "@earendil-works/pi-roam/v1";
import type { Context, FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { pluginFile } from "@earendil-works/chord/plugins";
import { startSupervisor } from "./child.ts";
import type { Supervisor } from "./child.ts";
import { ServerStatus } from "./contract.ts";
import { BookChange, changedBooks, openFeed } from "./feed.ts";
import { reevePlugin } from "./plugin.ts";

const FEED_AGAIN_MS = 500;

export const Reeve = reevePlugin.local("reeve", {
  version: 1,
  params: {},
  members: {
    status: ServerStatus,
    address: nullable(str()),
    changed: event(BookChange),
    wake: method(),
    startAgain: method(),
  },
});

export const serveReeve = (host: FacetHost<PiRoamPrincipal>) => {
  host.serve(Reeve, (_params, self) => {
    const wanted = self.writable(false);
    const status = self.writable<ServerStatus>({ kind: "idle" });
    const address = self.writable<string | null>(null);
    const changed = self.events<{ book: string }>();
    let supervisor: Supervisor | undefined;
    let run = 0;
    let feeding = false;

    const follow = async (url: string, ctx: Context) => {
      const sameServer = () => address.value === url && ctx.abortSignal?.aborted !== true;
      while (sameServer()) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one feed is open at a time, and the next one waits for the last to end.
          const feed = await openFeed(url, ctx.abortSignal ?? null);
          if (!sameServer()) {
            return;
          }
          run += 1;
          feeding = true;
          status.set({ kind: "ready", run });
          // oxlint-disable-next-line no-await-in-loop -- changes arrive one after another.
          for await (const book of changedBooks(feed)) {
            changed.emit({ book });
          }
        } catch (error) {
          if (ctx.abortSignal?.aborted === true) {
            throw error;
          }
        }
        feeding = false;
        if (sameServer()) {
          status.set({ kind: "starting" });
          // oxlint-disable-next-line no-await-in-loop -- a lost feed is opened again after a pause.
          await sleep(FEED_AGAIN_MS, ctx);
        }
      }
    };

    self.onLive(async (ctx) => {
      await until(wanted, (asked) => asked, ctx);
      status.set({ kind: "starting" });
      supervisor = startSupervisor(
        pluginFile("reeve/supervisor.mjs"),
        (told) => {
          if ("problem" in told) {
            status.set({ kind: "problem", ...told.problem });
            return;
          }
          address.set(told.url);
          if (status.value.kind === "problem") {
            status.set(feeding ? { kind: "ready", run } : { kind: "starting" });
          }
        },
        ctx,
      );
      await supervisor.ended.finally(() => {
        address.set(null);
      });
      if (ctx.abortSignal?.aborted !== true) {
        status.set({ kind: "starting" });
        throw new Error("cagin.reeve: reeve's supervisor stopped");
      }
    });
    self.on(address, async ({ value }, ctx) => {
      if (value !== null) {
        await follow(value, ctx);
      }
    });
    return {
      status: self.derive([status], ([value]) => value),
      address: self.derive([address], ([value]) => value),
      changed,
      // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
      wake: async () => {
        wanted.set(true);
        return null;
      },
      // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
      startAgain: async () => {
        if (status.value.kind === "problem") {
          supervisor?.retry();
          status.set({ kind: "starting" });
        }
        return null;
      },
    };
  });
  contribute(host, reevePlugin.id("keeps-reeve"), (self) => {
    self.get(Reeve, {});
  });
};
