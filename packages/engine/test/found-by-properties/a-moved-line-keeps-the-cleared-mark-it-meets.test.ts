import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { RuleAction } from "../helpers.ts";

const moveOntoTheOtherSide = Effect.fnUntraced(function* moveOneSide(
  cleared: "the side it meets" | "the side it moves" | "neither",
  { says = [], stored = false }: { says?: readonly RuleAction[]; stored?: boolean } = {},
) {
  const s = yield* scratch;
  const { id: checking } = yield* s.call("create_account", { name: "Checking" });
  const { id: savings } = yield* s.call("create_account", { name: "Savings" });
  const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);
  const { id: food } = present(categories.find((each) => each.name === "Food"));
  const { id } = yield* s.call("create_transaction", {
    date: today(),
    account: checking,
    amount: 500,
    transferAccount: savings,
  });
  if (cleared !== "neither") {
    const account = cleared === "the side it meets" ? checking : savings;
    yield* s.call("update_transaction", { id, account, cleared: true });
  }
  const actions: RuleAction[] = [
    { op: "set", field: "account", value: checking },
    ...says,
    { op: "set-split-amount", splitIndex: 1, method: "remainder" },
    { op: "set", field: "category", splitIndex: 1, value: food },
  ];
  if (stored) {
    yield* s.call("create_rule", {
      conditions: [{ field: "account", op: "is", value: savings }],
      actions,
      recategorize: false,
    });
  }
  const side = { ids: [id], account: savings };
  const { updated } = yield* s.call("apply_rules", stored ? side : { ...side, actions });
  const { postings } = present(updated[0]);
  expect(postings.map((each) => [each.accountId, each.amount])).toEqual([
    [checking, -500],
    [food, 500],
  ]);
  return present(postings[0]).cleared;
});

it.effect("keeps the mark of the side a rule moves the other one onto", () =>
  Effect.gen(function* keepsTheMarkItMeets() {
    expect(yield* moveOntoTheOtherSide("the side it meets")).toBe(true);
  }),
);

it.effect("takes its own mark along", () =>
  Effect.gen(function* takesItsOwnMarkAlong() {
    expect(yield* moveOntoTheOtherSide("the side it moves")).toBe(true);
  }),
);

it.effect("clears nothing that neither side had cleared", () =>
  Effect.gen(function* clearsNothingNew() {
    expect(yield* moveOntoTheOtherSide("neither")).toBe(false);
  }),
);

it.effect.each([false, true])("takes the mark off when the rule says so, stored: %s", (stored) =>
  Effect.gen(function* takesTheMarkOff() {
    const says: RuleAction[] = [{ op: "set", field: "cleared", value: false }];
    expect(yield* moveOntoTheOtherSide("the side it meets", { says, stored })).toBe(false);
  }),
);

it.effect("keeps the mark a stored rule says nothing of", () =>
  Effect.gen(function* keepsTheMarkOfAStoredRule() {
    expect(yield* moveOntoTheOtherSide("the side it meets", { stored: true })).toBe(true);
  }),
);
