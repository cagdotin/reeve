import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { added, changed, keyed, without } from "./keyed-rows.ts";

describe("keyed rows", () => {
  it.prop(
    "an added row gets an id of its own, and removing it leaves the rest",
    [Schema.Array(Schema.String), Schema.String],
    ([texts, extra]) => {
      let rows = keyed(["first"]);

      for (const text of texts) {
        rows = added(rows, text);
      }

      const more = added(rows, extra);
      const last = more.at(-1)?.id ?? 0;

      expect(new Set(more.map(({ id }) => id)).size).toBe(more.length);
      expect(without(more, last)).toEqual(rows);
      expect(changed(more, last, "x").filter(({ id }) => id !== last)).toEqual(rows);
    },
  );
});
