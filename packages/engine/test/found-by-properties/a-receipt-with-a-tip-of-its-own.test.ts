import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { vi } from "vitest";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

vi.mock("@reeve/contract/features", () => ({ FEATURES: { purchases: true } }));

let s: Scratch;

let checking: string;

let food: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
    bills = present(categories.find((each) => each.name === "Bills")).id;
  }),
);

it.effect("reads as applied when its tip went to a category a person named", () =>
  Effect.gen(function* readsAsAppliedWhenItsTip() {
    const { receipt } = yield* s.call("create_receipt", {
      date: today(),
      total: 1000,
      lines: [{ text: "Dinner", lineTotal: 1000, budgetCategoryId: food }],
    });

    const { id } = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -1200,
    });

    yield* s.call("link_receipt_payment", { receipt: receipt.id, transaction: id, amount: 1000 });

    const applied = yield* s.call("apply_receipt_to_transaction", {
      id: receipt.id,
      remainderCategory: bills,
    });

    expect(applied.receipt.status.applied).toBe(true);
    const after = yield* s.call("get_receipt", { id: receipt.id });
    expect(after.status.applied).toBe(true);
  }),
);
