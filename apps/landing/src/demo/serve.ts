import { Books } from "@reeve/engine";
import { apiLive } from "@reeve/server/api";
import { Effect, Layer } from "effect";
import { inetAddressFromStringUnsafe } from "effect/net/NetAddress";
import { HttpRouter, HttpServer } from "effect/http";

const thisPage = Layer.succeed(
  HttpServer.HttpServer,
  HttpServer.make({
    serve: () => Effect.void,
    address: inetAddressFromStringUnsafe("127.0.0.1:4620"),
  }),
);

export const fetchFrom = (books: Books["Service"]): typeof globalThis.fetch => {
  const { handler } = HttpRouter.toWebHandler(
    apiLive().pipe(
      Layer.provide([Layer.succeed(Books, books), thisPage, HttpServer.layerServices]),
    ),
    { disableLogger: true },
  );
  return (input, init) => handler(new Request(input, init));
};
