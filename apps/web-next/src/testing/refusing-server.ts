import { Context, Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { ReeveClient } from "#api/services/ReeveClient";

export class Requests extends Context.Service<Requests, Ref.Ref<number>>()(
  "@reeve/web-next/testing/refusing-server/Requests",
) {}

const refusing = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* refusing() {
    const requests = yield* Requests;

    return HttpClient.make((request) =>
      Ref.update(requests, (count) => count + 1).pipe(
        Effect.as(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
      ),
    ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://reeve.test")));
  }),
);

export const refusingServer = ReeveClient.layer.pipe(
  Layer.provide(refusing),
  Layer.provideMerge(Layer.effect(Requests, Ref.make(0))),
);
