import { Context, Effect, Layer, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { HttpClientError } from "effect/http";
import { ReeveClient } from "#api/services/ReeveClient";

export class Requests extends Context.Service<Requests, Ref.Ref<number>>()(
  "@reeve/web/testing/refusing-server/Requests",
) {}

const json = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

type Answer = (
  request: HttpClientRequest.HttpClientRequest,
  url: URL,
) => Effect.Effect<unknown, HttpClientError.HttpClientError> | null;

export const serverAnswering = (answer: Answer) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const body = answer(request, url);
      return body === null
        ? Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 })))
        : body.pipe(
            Effect.map((value) =>
              HttpClientResponse.fromWeb(
                request,
                new Response(json(value), { headers: { "content-type": "application/json" } }),
              ),
            ),
          );
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://reeve.test"))),
  );

export const refusingHttp = serverAnswering(() => null);

const counting = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* counting() {
    const requests = yield* Requests;
    const http = yield* HttpClient.HttpClient;
    return http.pipe(HttpClient.tapRequest(() => Ref.update(requests, (count) => count + 1)));
  }),
).pipe(Layer.provide(refusingHttp));

export const refusingServer = ReeveClient.layer.pipe(
  Layer.provide(counting),
  Layer.provideMerge(Layer.effect(Requests, Ref.make(0))),
);
