import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "@effect/vitest";
import { present, scratch } from "./helpers.ts";

it.effect("a merge that would leave postings out of balance is refused and changes nothing", () =>
  Effect.gen(function* refusesUnbalanced() {
    const s = yield* scratch;
    const account = (yield* s.call("create_account", { name: "Checking" })).id;
    const [category] = (yield* s.call("list_categories")).flatMap((group) => group.categories);
    const entry = { account, date: "2024-01-01", amount: -500 };
    const keep = (yield* s.call("create_transaction", entry)).id;
    const drop = yield* s.call("create_transaction", { ...entry, category: present(category).id });

    const client = new DatabaseSync((yield* s.call("check_book", { id: "my-budget" })).file);
    client
      .prepare("UPDATE postings SET amount = 400 WHERE transaction_id = ? AND amount = 500")
      .run(drop.id);
    client.close();

    const refused = yield* s.fails("merge_transactions", { keep, drop: drop.id });
    expect(refused.message).toBe("The postings of a transaction must sum to zero");
    const kept = yield* s.call("get_transaction", { id: keep });
    expect(kept.postings.map(({ amount }) => amount)).toEqual([-500, 500]);
    expect((yield* s.call("get_transaction", { id: drop.id })).postings).toHaveLength(2);
  }),
);
