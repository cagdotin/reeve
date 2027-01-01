import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { catalog } from "@reeve/contract/catalog";
import type { OperationInput } from "@reeve/contract/catalog";
import { Effect, FileSystem, Path } from "effect";
import { Command } from "effect/cli";
import { operationCommands } from "../src/commands.ts";

const given = Effect.fnUntraced(function* given(operation: keyof typeof catalog, args: string[]) {
  const inputs: OperationInput[] = [];
  const [found] = operationCommands({ [operation]: catalog[operation] }, (_, input) =>
    Effect.sync(() => {
      inputs.push(input);
      return [];
    }),
  );
  if (found === undefined) {
    return yield* Effect.die(`${operation} has no command`);
  }
  yield* Command.runWith(found.command, { version: "1.0.0" })([...args, "--json"]).pipe(
    Effect.exit,
  );
  return inputs;
});

const fileOf = Effect.fnUntraced(function* fileOf(content: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(yield* fs.makeTempDirectoryScoped({ prefix: "reeve-json-" }), "a.json");
  yield* fs.writeFileString(file, content);
  return file;
});

layer(NodeServices.layer)("a list no flag can spell, on the command line", (it) => {
  it.effect("comes from a JSON file, checked like any other input", () =>
    Effect.gen(function* comesFromAFile() {
      const lines = [{ text: "MILK, 1L", lineTotal: 129 }];
      const file = yield* fileOf(JSON.stringify(lines));
      const header = ["--date", "2026-10-10", "--total", "129"];
      expect(yield* given("create_receipt", [...header, "--lines", file])).toEqual([
        { date: "2026-10-10", total: 129, lines },
      ]);
      const wrong = yield* fileOf(JSON.stringify([{ text: "MILK", price: 129 }]));
      expect(yield* given("create_receipt", [...header, "--lines", wrong])).toEqual([]);
      expect(yield* given("create_receipt", [...header, "--lines", "gone.json"])).toEqual([]);
    }),
  );

  it.effect("stands beside ids in a change of a receipt", () =>
    Effect.gen(function* standsBesideIds() {
      const file = yield* fileOf('[{"id":"l1","quantity":2,"before":null}]');
      const args = ["r1", "--lines", file, "--remove-lines", "l2,l3"];
      expect(yield* given("update_receipt", args)).toEqual([
        {
          id: "r1",
          lines: [{ id: "l1", quantity: 2, before: null }],
          removeLines: ["l2", "l3"],
        },
      ]);
    }),
  );
});
