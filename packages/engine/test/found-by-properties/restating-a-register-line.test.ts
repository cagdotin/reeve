import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let savings: string;

let brokerage: string;

let food: string;

let bills: string;

const date = today();

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;
    brokerage = (yield* s.call("create_account", { name: "Brokerage", onBudget: false })).id;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
    bills = present(categories.find((each) => each.name === "Bills")).id;
  }),
);

const split = () =>
  s.call("create_transaction", {
    date,
    account: checking,
    amount: -300,
    splits: [
      { amount: -100, category: food },
      { amount: -200, category: bills },
    ],
  });

it.effect("takes a split's own amount back without its lines", () =>
  Effect.gen(function* takesASplitSOwnAmount() {
    const { id } = yield* split();
    const before = yield* s.call("get_transaction", { id });
    yield* s.call("update_transaction", { id, account: checking, amount: -300 });
    expect(yield* s.call("get_transaction", { id })).toEqual(before);
  }),
);

it.effect("still asks for the lines when a split's amount changes", () =>
  Effect.gen(function* stillAsksForTheLinesWhen() {
    const { id } = yield* split();
    const error = yield* s.fails("update_transaction", { id, account: checking, amount: -400 });
    expect(error._tag).toBe("InvalidRequest");
  }),
);

it.effect("keeps a posting's memo when the amount changes", () =>
  Effect.gen(function* keepsAPostingSMemoWhen() {
    const { id } = yield* s.call("create_journal_entry", {
      date,
      postings: [
        { account: checking, amount: -100, memo: "from the card" },
        { account: food, amount: 100, memo: "the groceries" },
      ],
    });

    yield* s.call("update_transaction", { id, account: checking, amount: -150 });
    const { postings } = yield* s.call("get_transaction", { id });
    expect(postings.map((each) => [each.amount, each.memo])).toEqual([
      [-150, "from the card"],
      [150, "the groceries"],
    ]);
  }),
);

it.effect("drops a memo a write names as empty", () =>
  Effect.gen(function* dropsAMemoAWriteNames() {
    const { id } = yield* s.call("create_journal_entry", {
      date,
      postings: [
        { account: checking, amount: -100 },
        { account: food, amount: 100, memo: "the groceries" },
      ],
    });

    yield* s.call("update_transaction", {
      id,
      postings: [
        { account: checking, amount: -100 },
        { account: food, amount: 100, memo: null },
      ],
    });
    const { postings } = yield* s.call("get_transaction", { id });
    expect(present(postings[1]).memo).toBeNull();
  }),
);

it.effect("keeps the postings in order when a transfer is edited from its far side", () =>
  Effect.gen(function* keepsThePostingsInOrderWhen() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: savings,
    });

    yield* s.call("update_transaction", { id, account: savings, amount: 150 });
    const { postings } = yield* s.call("get_transaction", { id });
    expect(postings.map((each) => each.accountId)).toEqual([checking, savings]);
  }),
);

it.effect("keeps a transfer line's category when its other side restates the amount", () =>
  Effect.gen(function* keepsATransferLineSCategory() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -300,
      splits: [
        { amount: -100, transferAccount: savings, category: food },
        { amount: -200, transferAccount: brokerage, category: bills },
      ],
    });

    const before = yield* s.call("get_transaction", { id });
    yield* s.call("update_transaction", { id, account: savings, amount: 100 });
    expect(yield* s.call("get_transaction", { id })).toEqual(before);
  }),
);

it.effect("drops a transfer's category once an edit from its far side leaves the budget", () =>
  Effect.gen(function* dropsATransferSCategoryOnce() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -300,
      splits: [
        { amount: -100, transferAccount: savings, category: food },
        { amount: -200, transferAccount: brokerage },
      ],
    });

    yield* s.call("update_transaction", {
      id,
      account: savings,
      amount: 100,
      splits: [
        { amount: 60, transferAccount: brokerage },
        { amount: 40, transferAccount: brokerage },
      ],
    });
    const { postings } = yield* s.call("get_transaction", { id });
    const own = postings.find((each) => each.accountId === savings);
    expect(present(own).categoryId).toBeNull();
  }),
);

it.effect("refuses a category on a transfer that never touches the budget", () =>
  Effect.gen(function* refusesACategoryOnATransfer() {
    const error = yield* s.fails("create_journal_entry", {
      date,
      postings: [
        { account: savings, amount: -100, category: food },
        { account: brokerage, amount: 100 },
      ],
    });

    expect(error._tag).toBe("InvalidRequest");
  }),
);
