// @effect-diagnostics asyncFunction:off globalFetch:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime.
import { until } from "@earendil-works/pi-roam/v1";
import type { Context, Reference } from "@earendil-works/pi-roam/v1";
import type { CallAnswer, CallArgs } from "./contract.ts";
import type { resolver } from "./operations.ts";
import { JsonRecord, parsed } from "./parsed.ts";
import { rightFor } from "./policy.ts";
import type { OperationInput, Right } from "./policy.ts";
import type { Reeve } from "./reeve.ts";
import type { Transfers } from "./transfers.ts";

const WITHOUT_A_BOOK = new Set(["GET /health", "GET /connection"]);

const JSON_TYPE = "application/json";

const inputOf = (body: Uint8Array | null): OperationInput =>
  (body === null ? undefined : parsed(JsonRecord, new TextDecoder().decode(body))) ?? {};

const NEEDS: Readonly<Record<Right, string>> = {
  read: "You may not see this budget.",
  write: "You may look at this budget, not change it. Ask its owner for more.",
  manage:
    "Only an admin of this budget may use files, whole books and bank credentials on this computer.",
};

const askedOf = (path: string) => {
  const { pathname, search } = new URL(path, "http://reeve");
  return { path: pathname.replace(/^\/api/u, ""), search };
};

export const reachable = async (reeve: Reference<typeof Reeve>, ctx: Context) => {
  await reeve.wake(ctx);
  const status = await until(
    reeve.status,
    ({ kind }) => kind === "ready" || kind === "problem",
    ctx,
  );
  const url = reeve.address.value;
  return status.kind === "ready" && url !== null
    ? { url, problem: null }
    : { problem: status.kind === "problem" ? status.title : "reeve is starting", url: null };
};

const wireError = (status: number, tag: string, message: string) => ({
  status,
  type: JSON_TYPE,
  disposition: null,
  body: new TextEncoder().encode(
    JSON.stringify(
      Object.fromEntries([
        ["_tag", tag],
        ["message", message],
      ]),
    ),
  ),
});

const refusal = (why: string) => wireError(400, "InvalidRequest", why);

const unavailable = (why: string) => wireError(500, "StorageError", why);

export const ask = async (
  reeve: Reference<typeof Reeve>,
  request: {
    readonly method: string;
    readonly path: string;
    readonly type: string | null;
    readonly body: Uint8Array | string | null;
    readonly caller?: string;
  },
  ctx: Context,
) => {
  const server = await reachable(reeve, ctx);
  if (server.url === null) {
    return unavailable(server.problem);
  }
  const headers = new Headers();
  if (request.type !== null && request.body !== null) {
    headers.set("content-type", request.type);
  }
  if (request.caller !== undefined) {
    headers.set("x-reeve-caller", request.caller);
  }
  const answer = await fetch(`${server.url}/api${request.path}`, {
    method: request.method,
    headers,
    body: request.body === null ? null : Buffer.from(request.body),
    signal: ctx.abortSignal ?? null,
  });
  return {
    status: answer.status,
    type: answer.headers.get("content-type"),
    disposition: answer.headers.get("content-disposition"),
    body: new Uint8Array(await answer.arrayBuffer()),
  };
};

export const callAsPerson = async (
  args: CallArgs,
  holder: {
    readonly reeve: Reference<typeof Reeve>;
    readonly resolve: ReturnType<typeof resolver>;
    readonly transfers: Transfers;
    readonly holds: (right: Right) => boolean;
  },
  ctx: Context,
): Promise<CallAnswer> => {
  const body = holder.transfers.whole(args.upload, args.body);
  const asked = askedOf(args.path);
  const route = holder.resolve(args.method, asked.path);
  const right = route === undefined ? undefined : rightFor(route.operation.name, inputOf(body));
  const plain = WITHOUT_A_BOOK.has(`${args.method} ${asked.path}`);
  if (!plain && right === undefined) {
    return { ...refusal("reeve in Pi does not offer this."), rest: null };
  }
  if (right !== undefined && !holder.holds(right)) {
    return { ...refusal(NEEDS[right]), rest: null };
  }
  const answer = await ask(
    holder.reeve,
    {
      method: args.method,
      path: `${route?.path ?? asked.path}${asked.search}`,
      type: args.type,
      body,
    },
    ctx,
  );
  const { body: first, more } = holder.transfers.first(answer.body);
  return { ...answer, body: first, rest: more };
};
