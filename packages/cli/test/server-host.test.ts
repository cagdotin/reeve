import { describe, expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { Served } from "./served.ts";

const statusWith = Effect.fnUntraced(function* statusWith(host: string) {
  const { send } = yield* Served;
  const response = yield* send("GET", "/api/openapi.json", { headers: { host } });

  return response.status;
});

describe("a request's Host", () => {
  layer(Served.layer)((it) => {
    it.effect.each([
      "evil.example",
      "evil.example:4620",
      "127.0.0.1.evil.example",
      "localhost.evil.example",
    ])("refuses %s, which is how a web page reaches a loopback server", (host) =>
      Effect.gen(function* refusesHost() {
        expect(yield* statusWith(host)).toBe(403);
      }),
    );

    it.effect.each(["127.0.0.1", "127.0.0.1:4620", "localhost", "localhost:5620", "[::1]:4620"])(
      "accepts %s",
      (host) =>
        Effect.gen(function* acceptsHost() {
          expect(yield* statusWith(host)).toBe(200);
        }),
    );
  });
});
