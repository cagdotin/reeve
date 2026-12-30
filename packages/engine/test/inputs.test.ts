import { Effect } from "effect";
import { vi } from "vitest";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

vi.mock("@reeve/contract/features", () => ({ FEATURES: { purchases: true } }));

let s: Scratch;

let book: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
  }),
);

const receipts = Effect.fnUntraced(function* receipts() {
  return (yield* s.call("list_receipts", { book })).receipts;
});

describe("operation inputs", () => {
  it.effect("rejects a field the input does not know, naming it", () =>
    Effect.gen(function* rejectsAFieldTheInputDoes() {
      const error = yield* s.fails("create_receipt", {
        book,
        date: "2026-10-10",
        total: 100,
        store: "Grocer",
      });

      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).toContain("Expected no excess property");
      expect(error.message).toContain(`["store"]`);
      expect(yield* receipts()).toEqual([]);
    }),
  );

  it.effect("rejects an unknown field inside a nested struct, with its path", () =>
    Effect.gen(function* rejectsAnUnknownFieldInsideA() {
      const error = yield* s.fails("create_receipt", {
        book,
        date: "2026-10-10",
        total: 100,
        payee: "Grocer",
        lines: [{ text: "MILK", lineTotal: 100, price: 100 }],
      });

      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).toContain(`["lines"][0]["price"]`);
      expect(yield* receipts()).toEqual([]);
    }),
  );

  it.effect("names every unknown field at once", () =>
    Effect.gen(function* namesEveryUnknownFieldAtOnce() {
      const error = yield* s.fails("create_account", {
        book,
        name: "Checking",
        kind: "x",
        typ: "y",
      });

      expect(error.message).toContain(`["kind"]`);
      expect(error.message).toContain(`["typ"]`);
    }),
  );

  it.effect("rejects unknown fields in operations outside a book", () =>
    Effect.gen(function* rejectsUnknownFieldsInOperationsOutside() {
      const error = yield* s.fails("create_book", { name: "Other", title: "Other" });
      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).toContain(`["title"]`);
      expect((yield* s.call("list_books")).map((each) => each.name)).toEqual(["Test"]);
    }),
  );

  it.effect("still takes the fields it knows", () =>
    Effect.gen(function* stillTakesTheFieldsItKnows() {
      const { receipt } = yield* s.call("create_receipt", {
        book,
        date: "2026-10-10",
        total: 100,
        payee: "Grocer",
        lines: [{ text: "MILK", lineTotal: 100 }],
      });

      expect(receipt.payee).toBe("Grocer");
    }),
  );
});
