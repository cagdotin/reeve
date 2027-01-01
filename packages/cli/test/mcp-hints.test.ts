import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { mcpSession, Served } from "./served.ts";

layer(Served.layer)("what MCP tells an agent about a tool", (it) => {
  it.effect("calls a read read-only, and neither a write nor a read that writes a file", () =>
    Effect.gen(function* callsReadsReadOnly() {
      const { call } = yield* mcpSession;
      const { tools = [] } = (yield* call("tools/list", {})).result ?? {};
      const hints = new Map(tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]));
      expect(hints.get("run_saved_report")).toBe(true);
      expect(hints.get("categorize_transactions")).toBe(false);
      expect(hints.get("export_book")).toBe(false);
    }),
  );
});
