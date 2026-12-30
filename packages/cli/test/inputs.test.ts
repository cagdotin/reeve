import { describe, expect, it, layer } from "@effect/vitest";
import { connect } from "@reeve/client";
import type { OperationInput } from "@reeve/contract/catalog";
import { Effect, FileSystem, Schema } from "effect";
import { NodeServices } from "@effect/platform-node";
import { FailureBody, Served, mcpSession } from "./served.ts";

const transaction = { date: "2026-10-10", account: "checking", amount: -100 };

const misspelled = { ...transaction, store: "Grocer" };

const nested = { ...transaction, splits: [{ amount: -100, price: 100 }] };

const failureOf = Effect.fnUntraced(function* failureOf(
  method: "GET" | "POST",
  path: string,
  body?: Schema.JsonObject,
) {
  const { send } = yield* Served;
  const response = yield* send(method, path, body === undefined ? {} : { body });
  const failure = yield* Schema.decodeUnknownEffect(FailureBody)(yield* response.json);

  return { status: response.status, ...failure };
});

describe("HTTP", () => {
  layer(Served.layer)((served) => {
    served.effect("answers an unknown body field with a 400 naming it", () =>
      Effect.gen(function* unknownBodyField() {
        const failure = yield* failureOf("POST", "/api/books/~/transactions", misspelled);
        expect(failure.status).toBe(400);
        expect(failure._tag).toBe("InvalidRequest");
        expect(failure.message).toContain(`["store"]`);
      }),
    );

    served.effect("names an unknown field in a nested struct by its path", () =>
      Effect.gen(function* unknownNestedField() {
        const failure = yield* failureOf("POST", "/api/books/~/transactions", nested);
        expect(failure.status).toBe(400);
        expect(failure.message).toContain(`["splits"][0]["price"]`);
      }),
    );

    served.effect("refuses an unknown field deep in a saved report and saves nothing", () =>
      Effect.gen(function* unknownReportField() {
        const { send } = yield* Served;

        const list = send("GET", "/api/books/~/saved-reports").pipe(
          Effect.flatMap((response) => response.json),
        );

        const before = yield* list;

        const failure = yield* failureOf("POST", "/api/books/~/saved-reports", {
          name: "Invalid",
          definition: {
            version: 1,
            type: "net-worth",
            settings: { timeFrame: { start: "2026-01", extra: true } },
            scope: { accounts: { mode: "all" } },
          },
        });

        expect(failure.status).toBe(400);
        expect(failure.message).toContain(`["extra"]`);
        expect(yield* list).toEqual(before);
      }),
    );

    served.effect("answers an unknown query parameter with a 400 naming it", () =>
      Effect.gen(function* unknownQueryParameter() {
        const failure = yield* failureOf("GET", "/api/books/~/accounts?colour=red");
        expect(failure.status).toBe(400);
        expect(failure.message).toContain(`["colour"]`);
      }),
    );
  });
});

describe("MCP", () => {
  layer(Served.layer)((served) => {
    served.effect("refuses an unknown argument, naming it", () =>
      Effect.gen(function* unknownArgument() {
        const { call } = yield* mcpSession;

        const answer = yield* call("tools/call", {
          name: "create_transaction",
          arguments: misspelled,
        });

        expect(answer.error?.code).toBe(-32_602);
        expect(answer.error?.message).toContain(`["store"]`);

        const nestedAnswer = yield* call("tools/call", {
          name: "create_transaction",
          arguments: nested,
        });

        expect(nestedAnswer.error?.message).toContain(`["splits"][0]["price"]`);
      }),
    );

    served.effect("tells agents in each tool's schema that no other argument is allowed", () =>
      Effect.gen(function* closedToolSchemas() {
        const { call } = yield* mcpSession;
        const { result } = yield* call("tools/list", {});
        const tool = result?.tools?.find((each) => each.name === "create_transaction");
        expect(tool?.inputSchema.additionalProperties).toBe(false);
      }),
    );
  });
});

const refusalOf = Effect.fnUntraced(function* refusalOf(
  home: string,
  name: string,
  input: OperationInput,
) {
  const connection = yield* connect({ home });

  return yield* connection.run(name, input).pipe(Effect.asVoid, Effect.flip);
});

describe("connect()", () => {
  it.effect("refuses an unknown field on the engine in this process", () =>
    Effect.gen(function* refusedByTheEngine() {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-test-" });
      const error = yield* refusalOf(home, "create_transaction", misspelled);
      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).toContain(`["store"]`);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  layer(Served.layer)((served) => {
    served.effect("refuses an unknown field before sending it to a server", () =>
      Effect.gen(function* refusedBeforeSending() {
        const { home } = yield* Served;
        const error = yield* refusalOf(home, "create_transaction", nested);
        expect(error._tag).toBe("InvalidRequest");
        expect(error.message).toContain(`["splits"][0]["price"]`);
      }),
    );
  });
});
