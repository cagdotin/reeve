import { describe, expect, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { FailureBody, Served } from "./served.ts";

const HOST = "127.0.0.1:4620";

const redo = Effect.fnUntraced(function* redo(headers: Readonly<Record<string, string>>) {
  const { send } = yield* Served;
  return yield* send("POST", "/api/books/~/redo", { headers });
});

const open = Effect.fnUntraced(function* open(
  path: string,
  headers: Readonly<Record<string, string>>,
) {
  const { send } = yield* Served;
  const response = yield* send("GET", path, { headers });
  return response.status;
});

const fromPageOf = (site: string, mode: string, dest: string) => ({
  "sec-fetch-site": site,
  "sec-fetch-mode": mode,
  "sec-fetch-dest": dest,
});

const IMAGE = fromPageOf("cross-site", "no-cors", "image");

const LINK = fromPageOf("cross-site", "navigate", "document");

describe("a request another website makes", () => {
  layer(Served.layer)((it) => {
    it.effect.each([
      "http://evil.example",
      "http://evil.example:4620",
      "https://127.0.0.1:4620",
      "http://127.0.0.1:3000",
      "http://localhost:4620",
      "http://127.0.0.1:4620.evil.example",
      "null",
    ])("cannot run an operation that takes no body, from %s", (origin) =>
      Effect.gen(function* refusesOrigin() {
        const response = yield* redo({ host: HOST, origin });
        expect(response.status).toBe(403);
        const failure = yield* Schema.decodeUnknownEffect(FailureBody)(yield* response.json);
        expect(failure._tag).toBe("InvalidRequest");
        expect(failure.message).toContain("another website");
      }),
    );

    it.effect.each(["/api/events", "/api/books", "/mcp", "/", "/api/openapi.json"])(
      "cannot open %s with its Origin",
      (path) =>
        Effect.gen(function* refusesStream() {
          expect(yield* open(path, { host: HOST, origin: "http://evil.example" })).toBe(403);
        }),
    );

    it.effect.each([
      ["an image of a receipt photo", "/api/books/~/receipt-photos/p/file", IMAGE],
      ["another local port's image", "/api/books", { ...IMAGE, "sec-fetch-site": "same-site" }],
      ["a script", "/assets/app.js", fromPageOf("cross-site", "no-cors", "script")],
      ["a frame of the app", "/accounts", fromPageOf("cross-site", "navigate", "iframe")],
      ["a link into the API", "/api/books", LINK],
      ["a link into MCP", "/mcp", LINK],
      ["a link with a doubled slash", "//api/books", LINK],
      ["a link in capitals", "/API/books", LINK],
      ["a link with an encoded letter", "/%61pi/books", LINK],
    ] as const)("cannot load %s, which a browser sends without an Origin", ([, path, headers]) =>
      Effect.gen(function* refusesSubresource() {
        expect(yield* open(path, headers)).toBe(403);
      }),
    );

    it.effect("may link to a page of the app", () =>
      Effect.gen(function* followsLink() {
        expect(yield* open("/accounts", LINK)).not.toBe(403);
      }),
    );
  });
});

describe("a request one of reeve's own clients makes", () => {
  layer(Served.layer)((it) => {
    it.effect.each([
      ["the web app", { host: HOST, origin: `http://${HOST}`, "sec-fetch-site": "same-origin" }],
      ["the Vite dev server", { host: "localhost:5620", origin: "http://localhost:5620" }],
      ["the CLI, whose fetch names only a mode", { "sec-fetch-mode": "cors" }],
      ["a program that sends no Origin", {}],
    ] as const)("runs for %s", ([, headers]) =>
      Effect.gen(function* answersClient() {
        const response = yield* redo(headers);
        expect(response.status).toBe(200);
      }),
    );

    it.effect("reads for the web app, whose GET names no Origin, and for a typed address", () =>
      Effect.gen(function* answersReads() {
        const own = fromPageOf("same-origin", "cors", "empty");
        const typed = fromPageOf("none", "navigate", "document");
        expect(yield* open("/api/books", own)).toBe(200);
        expect(yield* open("/api/books", typed)).toBe(200);
      }),
    );
  });
});
