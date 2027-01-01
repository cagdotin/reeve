import { describe, expect, it, layer } from "@effect/vitest";
import { NodeServices } from "@effect/platform-node";
import { connect, Connection } from "@reeve/client";
import { availableCatalog, purchases } from "@reeve/contract/catalog";
import { FEATURES } from "@reeve/contract/features";
import { Effect, FileSystem, Layer, Path, Schema, Stream } from "effect";
import { CliOutput, Command } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { home as cliHome, reeve } from "../src/reeve.ts";
import { SKILL } from "../src/skill.ts";
import { FailureBody, Served, mcpSession } from "./served.ts";

// oxlint-disable-next-line landmines/no-flake-masking-timeout -- This test starts the real CLI in its own process, about 2.4 s of CPU, which outlasts the 5 s default on a loaded machine.
const CLI_START = { timeout: 20_000 };

const receiptInput = { date: "2026-01-01", total: 100 };

const tagOf = Effect.fnUntraced(function* tagOf(
  answer: Effect.Success<ReturnType<Served["Service"]["send"]>>,
) {
  const { _tag } = yield* Schema.decodeUnknownEffect(FailureBody)(yield* answer.json);
  return _tag;
});

const runCli = Effect.fnUntraced(function* runCli(args: readonly string[]) {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const { home } = yield* Served;
  const handle = yield* spawner.spawn(
    ChildProcess.make(
      process.execPath,
      [path.resolve(import.meta.dirname, "../src/main.ts"), ...args],
      { env: { REEVE_HOME: home }, extendEnv: true },
    ),
  );

  const [stdout, stderr, status] = yield* Effect.all(
    [
      Stream.mkString(Stream.decodeText(handle.stdout)),
      Stream.mkString(Stream.decodeText(handle.stderr)),
      handle.exitCode,
    ],
    { concurrency: "unbounded" },
  );
  return { stdout, stderr, status };
}, Effect.scoped);

const helpFor = Effect.fnUntraced(function* helpFor(command: readonly string[]) {
  const { formatCliError, formatError, formatErrors, formatHelpDoc, formatVersion } =
    CliOutput.defaultFormatter({ colors: false });
  const help: string[] = [];
  yield* Command.runWith(reeve, { version: "1.0.0" })([...command, "--help"]).pipe(
    Effect.provideService(CliOutput.Formatter, {
      formatCliError,
      formatError,
      formatErrors,
      formatVersion,
      formatHelpDoc: (doc) => {
        help.push(formatHelpDoc(doc));
        return "";
      },
    }),
  );
  return help.join("\n");
});

describe("purchases is frozen in the normal build", () => {
  it("is source-controlled off, with no public operations or automation setting", () => {
    expect(FEATURES.purchases).toBe(false);
    const operations = availableCatalog();
    for (const name of Object.keys(purchases)) {
      expect(operations).not.toHaveProperty(name);
    }
    expect(operations).toHaveProperty("update_book");
    expect(operations.update_book?.input.fields).not.toHaveProperty("autoApplyReceipts");
    expect(SKILL).not.toMatch(/create_receipt|create_product|item_spending|autoApplyReceipts/u);
  });

  it.effect(
    "filters the connection used by stdio MCP and rejects unavailable calls before opening a book",
    () =>
      Effect.gen(function* filteredConnection() {
        const fs = yield* FileSystem.FileSystem;
        const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-no-purchases-" });
        const connection = yield* connect({ home: scratch });
        expect(connection.operations).not.toHaveProperty("create_receipt");
        const failure = yield* connection
          .run("create_receipt", receiptInput)
          .pipe(Effect.asVoid, Effect.flip);
        expect(failure._tag).toBe("InvalidRequest");
        expect(yield* fs.readDirectory(scratch)).toEqual([]);
      }).pipe(Effect.provide(NodeServices.layer)),
  );

  layer(Layer.provideMerge(Connection.layer({ home: cliHome }), NodeServices.layer))((help) => {
    help.effect("the CLI's help offers no purchase command", () =>
      Effect.gen(function* helpWithoutPurchases() {
        const offered = yield* helpFor([]);
        expect(offered).toContain("transactions");
        expect(offered).not.toMatch(/receipts|products|items/u);
      }),
    );

    help.effect("the CLI's help offers no purchase flag", () =>
      Effect.gen(function* flagsWithoutPurchases() {
        const offered = yield* helpFor(["books", "update"]);
        expect(offered).toContain("--name");
        expect(offered).not.toContain("auto-apply-receipts");
      }),
    );
  });

  layer(Served.layer)((served) => {
    served.effect("does not publish purchase paths or the setting in OpenAPI", () =>
      Effect.gen(function* openApiWithoutPurchases() {
        const { send } = yield* Served;
        const response = yield* send("GET", "/api/openapi.json");
        const document = yield* Schema.decodeUnknownEffect(
          Schema.Struct({ paths: Schema.Record(Schema.String, Schema.Json) }),
        )(yield* response.json);
        expect(yield* response.text).not.toMatch(/receipt-photos/u);
        for (const operation of Object.values(purchases)) {
          expect(document.paths).not.toHaveProperty([
            `/api${operation.http.path.replaceAll(/:(?<key>\w+)/gu, "{$<key>}")}`,
          ]);
        }
      }),
    );

    served.effect(
      "answers every frozen HTTP operation and the binary photo route with a JSON 404",
      () =>
        Effect.gen(function* frozenRoutes() {
          const { send } = yield* Served;
          for (const { http } of Object.values(purchases)) {
            const path = http.path.replaceAll(/:(?<key>\w+)/gu, (_, key: string) =>
              key === "book" ? "~" : "missing",
            );
            const response = yield* send(
              http.method,
              `/api${path}`,
              http.method === "GET" ? {} : { body: {} },
            );
            expect({ path, status: response.status }).toEqual({ path, status: 404 });
            expect(yield* tagOf(response)).toBe("RouteNotFound");
          }
          const response = yield* send("GET", "/api/books/~/receipt-photos/missing/file");
          expect(response.status).toBe(404);
          expect(yield* tagOf(response)).toBe("RouteNotFound");
        }),
    );

    served.effect("rejects the old automation input rather than silently dropping it", () =>
      Effect.gen(function* oldAutomationInput() {
        const { send } = yield* Served;
        const response = yield* send("PATCH", "/api/books/~", {
          body: { autoApplyReceipts: true },
        });
        expect(response.status).toBe(400);
        expect(yield* tagOf(response)).toBe("InvalidRequest");
      }),
    );

    served.effect("does not advertise purchase tools or workflows in MCP", () =>
      Effect.gen(function* mcpWithoutPurchases() {
        const { initialized, call } = yield* mcpSession;
        expect(initialized.result?.instructions).toContain("create_transaction");
        expect(initialized.result?.instructions).not.toContain("create_receipt");
        const listed = yield* call("tools/list", {});
        const names = listed.result?.tools?.map((tool) => tool.name);
        expect(names).toContain("create_transaction");
        for (const name of Object.keys(purchases)) {
          expect(names).not.toContain(name);
        }
        const called = yield* call("tools/call", {
          name: "create_receipt",
          arguments: receiptInput,
        });
        expect(called.error).toBeDefined();
      }),
    );

    served.effect(
      "refuses a purchase command in the real CLI",
      () =>
        Effect.gen(function* refusedCommand() {
          const refused = yield* runCli(["receipts", "list"]);
          expect(refused.status).not.toBe(0);
          expect(refused.stderr).toMatch(/receipts/u);
          expect(refused.stdout).toContain("transactions");
          expect(refused.stdout).not.toMatch(/receipts|products|items/u);
        }),
      CLI_START,
    );
  });
});
