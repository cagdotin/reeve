import { describe, expect, it, layer } from "@effect/vitest";
import { NodeServices } from "@effect/platform-node";
import { Connection } from "@reeve/client";
import { purchases } from "@reeve/contract/catalog";
import { Effect, Layer, Schema } from "effect";
import { CliOutput, Command } from "effect/cli";
import { home as cliHome, reeve } from "../src/reeve.ts";
import { SKILL } from "../src/skill.ts";
import { Served, mcpSession } from "./served.ts";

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

describe("Purchases is offered on every surface outside the app", () => {
  it("is in the skill, as a workflow and as operations", () => {
    for (const name of Object.keys(purchases)) {
      expect(SKILL).toContain(`\`${name}\``);
    }
    expect(SKILL).toContain("autoApplyReceipts");
  });

  layer(Layer.provideMerge(Connection.layer({ home: cliHome }), NodeServices.layer))((help) => {
    help.effect("the CLI's help offers its commands and the automation flag", () =>
      Effect.gen(function* helpWithPurchases() {
        const offered = yield* helpFor([]);
        for (const group of ["receipts", "products", "items"]) {
          expect(offered).toContain(group);
        }
        expect(yield* helpFor(["receipts"])).toContain("apply");
        expect(yield* helpFor(["books", "update"])).toContain("auto-apply-receipts");
      }),
    );
  });

  layer(Served.layer)((served) => {
    served.effect("OpenAPI publishes every operation", () =>
      Effect.gen(function* openApiWithPurchases() {
        const { send } = yield* Served;
        const response = yield* send("GET", "/api/openapi.json");
        const { paths } = yield* Schema.decodeUnknownEffect(
          Schema.Struct({ paths: Schema.Record(Schema.String, Schema.Json) }),
        )(yield* response.json);
        for (const { http } of Object.values(purchases)) {
          expect(Object.keys(paths)).toContain(
            `/api${http.path.replaceAll(/:(?<key>\w+)/gu, "{$<key>}")}`,
          );
        }
      }),
    );

    served.effect("MCP lists every operation and says how to add a receipt", () =>
      Effect.gen(function* mcpWithPurchases() {
        const { initialized, call } = yield* mcpSession;
        expect(initialized.result?.instructions).toContain("create_receipt");
        const listed = yield* call("tools/list", {});
        const names = listed.result?.tools?.map((tool) => tool.name);
        expect(names).toEqual(expect.arrayContaining(Object.keys(purchases)));
      }),
    );

    served.effect("a photo is served as the image it is, and automation starts off", () =>
      Effect.gen(function* photoOverHttp() {
        const { send } = yield* Served;
        const Created = Schema.Struct({ receipt: Schema.Struct({ id: Schema.String }) });
        const { receipt } = yield* Schema.decodeUnknownEffect(Created)(
          yield* (yield* send("POST", "/api/books/~/receipts", {
            body: { date: "2026-01-01", total: 100 },
          })).json,
        );
        const png = Buffer.from("89504e470d0a1a0a", "hex");
        const { id } = yield* Schema.decodeUnknownEffect(Schema.Struct({ id: Schema.String }))(
          yield* (yield* send("POST", `/api/books/~/receipts/${receipt.id}/photos`, {
            body: { content: png.toString("base64"), fileName: "till.png" },
          })).json,
        );
        const photo = yield* send("GET", `/api/books/~/receipt-photos/${id}/file`);
        expect(photo.status).toBe(200);
        expect(photo.headers["content-type"]).toBe("image/png");
        expect(Buffer.from(yield* photo.arrayBuffer)).toEqual(png);
        const book = yield* (yield* send("GET", "/api/books/~")).json;
        expect(book).toMatchObject({ settings: { autoApplyReceipts: false } });
      }),
    );
  });
});
