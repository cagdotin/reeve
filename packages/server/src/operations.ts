import { isDomainError } from "@reeve/contract";
import type { DomainError } from "@reeve/contract";
import type { ServedApi } from "@reeve/contract/api";
import { callerIn } from "@reeve/contract/caller";
import { Books, Caller, runOperation } from "@reeve/engine";
import { Effect } from "effect";
import type { Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import type { HttpApiGroup } from "effect/http-api";
import type { HttpServerRequest } from "effect/http";

interface Request {
  readonly request: Pick<HttpServerRequest.HttpServerRequest, "headers">;
  readonly params?: Record<string, string>;
  readonly query?: object;
  readonly payload?: object;
}

interface Handlers {
  readonly handle: (
    name: string,
    handler: (request: Request) => Effect.Effect<unknown, DomainError>,
  ) => Handlers;
}

const build = (api: ServedApi) =>
  Effect.fnUntraced(function* operationHandlers(handlers: Handlers) {
    const books = yield* Books;
    let group = handlers;
    for (const endpoint of Object.values(api.groups.operations.endpoints)) {
      const name = endpoint.identifier;
      group = group.handle(name, ({ request, params, query, payload }) =>
        runOperation(name, { ...query, ...payload, ...params }).pipe(
          Effect.provideServiceEffect(Caller, callerIn(request.headers)),
          Effect.provideService(Books, books),
          Effect.catchIf(isDomainError, Effect.fail, Effect.die),
        ),
      );
    }
    return group;
  });

export const operationsLive = (
  api: ServedApi,
): Layer.Layer<HttpApiGroup.Service<"reeve", "operations">, never, Books> =>
  HttpApiBuilder.group(
    api,
    "operations",
    // SAFETY: build(api) handles every endpoint of the operations group, each with the operation of its name.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the group's endpoints come from the runtime catalog, so its handler type cannot be spelled here.
    build(api) as never,
  );
