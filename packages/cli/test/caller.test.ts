import { expect, layer } from "@effect/vitest";
import { CALLER_HEADER } from "@reeve/contract/caller";
import { Effect, Schema } from "effect";
import { FailureBody, mcpSession, Served } from "./served.ts";

const AGENT = "session-1";

const named = (caller: string) => ({ [CALLER_HEADER]: caller });

const addPayee = Effect.fnUntraced(function* addPayee(
  name: string,
  headers: Readonly<Record<string, string>> = {},
) {
  const { send } = yield* Served;
  const answer = yield* send("POST", "/api/books/~/payees", { headers, body: { name } });
  return answer.status;
});

const undoBy = Effect.fnUntraced(function* undoBy(by: string) {
  const { send } = yield* Served;
  const answer = yield* send("POST", "/api/books/~/undo", { body: { by } });
  return { status: answer.status, body: yield* answer.json };
});

const failureOf = Schema.decodeUnknownSync(FailureBody);

layer(Served.layer)("the caller a request names", (it) => {
  it.effect("owns the change it made over HTTP, and nobody else's", () =>
    Effect.gen(function* ownsItsChange() {
      expect(yield* addPayee("Agent", named(AGENT))).toBe(200);
      expect(yield* undoBy(AGENT)).toEqual({ status: 200, body: { done: true } });
      expect(yield* addPayee("Agent", named(AGENT))).toBe(200);
      expect(yield* addPayee("Person")).toBe(200);
      const { status, body } = yield* undoBy(AGENT);
      expect(status).toBe(400);
      expect(failureOf(body).message).toContain("Nothing was undone");
    }),
  );

  it.effect("owns the change it made over MCP", () =>
    Effect.gen(function* ownsItOverMcp() {
      const { call } = yield* mcpSession;
      yield* call("tools/call", { name: "create_payee", arguments: { name: "Tool" } }, named("m"));
      expect(yield* undoBy(AGENT)).toMatchObject({ status: 400 });
      expect(yield* undoBy("m")).toEqual({ status: 200, body: { done: true } });
    }),
  );

  it.effect("fits in 200 characters, or the request is refused before it writes", () =>
    Effect.gen(function* fitsIn200() {
      const { send } = yield* Served;
      expect(yield* addPayee("Long", named("x".repeat(201)))).toBe(400);
      const payees = yield* send("GET", "/api/books/~/payees");
      expect(JSON.stringify(yield* payees.json)).not.toContain("Long");
      expect(yield* addPayee("Fits", named("x".repeat(200)))).toBe(200);
    }),
  );
});
