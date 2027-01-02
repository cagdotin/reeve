import { InvalidRequest } from "@reeve/contract";
import { makeApi, Validation } from "@reeve/contract/api";
import { catalog } from "@reeve/contract/catalog";
import type { Operation } from "@reeve/contract/catalog";
import { Effect, Layer } from "effect";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";
import { appLive } from "./app.ts";
import { operationsLive } from "./operations.ts";

const ValidationLive = HttpApiMiddleware.layerSchemaErrorTransform(Validation, (issue) =>
  issue.kind === "Body" || issue.kind === "ResponseHeaders"
    ? Effect.fail(issue)
    : Effect.fail(new InvalidRequest({ message: issue.cause.message })),
);

export const apiLive = () => {
  const api = makeApi<Record<string, Operation>>(catalog);
  return HttpApiBuilder.layer(api, { openapiPath: "/api/openapi.json" }).pipe(
    Layer.provide([operationsLive(api), appLive(api)]),
    Layer.provide(ValidationLive),
  );
};
