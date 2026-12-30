import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { localNoon, present, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const TODAY = "2024-06-10";

interface StoredColumns {
  readonly conditions: string;
  readonly actions: string;
}

interface OddRule {
  readonly name: string;
  readonly odd: (stored: StoredColumns) => StoredColumns;
  readonly posts: readonly number[];
  readonly forecast: number;
}

const withExtraItem = (list: string, item: string) => list.replace(/\]$/u, `,${item}]`);

const oddRules: readonly OddRule[] = [
  {
    name: "a condition without an op",
    odd: (stored) => ({
      ...stored,
      conditions: withExtraItem(stored.conditions, '{"field":"notes","value":"x"}'),
    }),
    posts: [-1500],
    forecast: -6500,
  },
  {
    name: "an action without an op",
    odd: (stored) => ({
      ...stored,
      actions: withExtraItem(stored.actions, '{"field":"notes","value":"x"}'),
    }),
    posts: [-1500],
    forecast: -6500,
  },
  {
    name: "an amount that is text",
    odd: (stored) => ({
      ...stored,
      conditions: stored.conditions.replace("-1500", '"-1500"'),
    }),
    posts: [],
    forecast: -5000,
  },
  {
    name: "an amount condition without an op",
    odd: (stored) => ({
      ...stored,
      conditions: stored.conditions.replace('"op":"isapprox","field":"amount"', '"field":"amount"'),
    }),
    posts: [],
    forecast: -5000,
  },
  {
    name: "conditions that are not a list",
    odd: (stored) => ({ ...stored, conditions: `{"all":${stored.conditions}}` }),
    posts: [],
    forecast: -5000,
  },
  {
    name: "actions that are not a list",
    odd: (stored) => ({ ...stored, actions: `{"all":${stored.actions}}` }),
    posts: [],
    forecast: -6500,
  },
];

const PLAIN_AMOUNT = '"op":"isapprox","field":"amount","value":-1500';

const mismatched = [
  {
    name: "a range under is",
    condition: '"op":"is","field":"amount","value":{"num1":-1000,"num2":-2100}',
    amount: { op: "is", value: { num1: -1000, num2: -2100 } },
    posts: -1550,
  },
  {
    name: "a range under isapprox",
    condition: '"op":"isapprox","field":"amount","value":{"num1":-1000,"num2":-2100}',
    amount: { op: "isapprox", value: { num1: -1000, num2: -2100 } },
    posts: -1550,
  },
  {
    name: "one number under isbetween",
    condition: '"op":"isbetween","field":"amount","value":-1500',
    amount: { op: "isbetween", value: -1500 },
    posts: -1500,
  },
] as const;

const halfRange = '"op":"is","field":"amount","value":{"num1":-1000}';

describe("a schedule whose stored rule is odd, beside a healthy one", () => {
  let s: Scratch;

  let book: string;

  let checking: string;

  let healthy: string;

  let odd: string;

  let oddRule: string;

  const inFile = <A>(run: (db: DatabaseSync) => A): A => {
    const db = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));

    try {
      return run(db);
    } finally {
      db.close();
    }
  };

  const stored = (): StoredColumns => {
    const row = present(
      inFile((db) => db.prepare("SELECT conditions, actions FROM rules WHERE id = ?").get(oddRule)),
    );

    return { conditions: String(row.conditions), actions: String(row.actions) };
  };

  const store = (columns: StoredColumns) => {
    inFile((db) =>
      db
        .prepare("UPDATE rules SET conditions = ?, actions = ? WHERE id = ?")
        .run(columns.conditions, columns.actions, oddRule),
    );
  };

  const makeOdd = ({ odd: change }: OddRule) => {
    const before = stored();
    const after = change(before);
    expect(after, "the stored rule is really changed").not.toEqual(before);
    store(after);
  };

  const posted = Effect.fnUntraced(function* posted(schedule: string) {
    const { rows } = yield* s.call("list_transactions", { book, account: checking });

    return rows.filter((row) => row.scheduleId === schedule).map((row) => row.amount);
  });

  beforeEach(() =>
    Effect.gen(function* setUp() {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(localNoon(TODAY));
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;

      const monthly = {
        book,
        account: checking,
        date: TODAY,
        frequency: "monthly",
        postsTransaction: true,
      } as const;

      const phone = yield* s.call("create_schedule", {
        ...monthly,
        name: "Phone",
        payee: "Carrier",
        amount: -1500,
      });

      const rent = yield* s.call("create_schedule", { ...monthly, name: "Rent", amount: -5000 });

      odd = phone.id;
      oddRule = phone.ruleId;
      healthy = rent.id;
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  it.effect.each(oddRules)("still lists both: $name", (rule) =>
    Effect.gen(function* stillListsBoth() {
      makeOdd(rule);
      const listed = yield* s.call("list_schedules", { book });
      expect(new Set(listed.map((each) => each.id))).toEqual(new Set([odd, healthy]));
      const activity = yield* s.call("schedule_activity", { book });
      const rent = activity.schedules.find((each) => each.id === healthy);
      expect(present(rent).expected).toBe(-5000);
      const coming = yield* s.call("list_scheduled_transactions", { book });
      expect(coming.some((each) => each.scheduleId === healthy && each.amount === -5000)).toBe(
        true,
      );
      const forecast = yield* s.call("forecast_balances", { book, to: TODAY });
      expect(present(forecast.dataPoints.at(-1)).balance).toBe(rule.forecast);
    }),
  );

  it.effect.each(oddRules)("posts the healthy one once, and no wrong amount: $name", (rule) =>
    Effect.gen(function* postsTheHealthyOneOnce() {
      makeOdd(rule);
      yield* s.call("run_schedules", { book });
      yield* s.call("run_schedules", { book });
      expect(yield* posted(healthy)).toEqual([-5000]);
      expect(yield* posted(odd)).toEqual(rule.posts);
    }),
  );

  it.effect.each(oddRules.filter((rule) => rule.posts.length === 0))(
    "refuses to post it by hand: $name",
    (rule) =>
      Effect.gen(function* refusesToPostItByHand() {
        makeOdd(rule);
        const error = yield* s.fails("post_schedule_transaction", { book, id: odd });
        expect(error._tag).toBe("InvalidRequest");
        expect(yield* posted(odd)).toEqual([]);
      }),
  );

  it.effect.each(oddRules.filter((rule) => rule.name !== "an amount that is text"))(
    "refuses to store a filtered rule, deletes it, and leaves the other alone: $name",
    (rule) =>
      Effect.gen(function* refusesToStoreAFilteredRule() {
        makeOdd(rule);
        const before = stored();

        for (const change of [{ amount: -1600 }, { notes: "n" }, { date: "2024-06-20" }]) {
          const error = yield* s.fails("update_schedule", { book, id: odd, ...change });
          expect(error._tag).toBe("InvalidRequest");
          expect(error.message).toContain('"Phone"');
        }

        expect(stored()).toEqual(before);
        const rent = yield* s.call("update_schedule", { book, id: healthy, amount: -5100 });
        expect(rent.amount).toEqual({ op: "isapprox", value: -5100 });
        yield* s.call("delete_schedule", { book, id: odd });
        const left = yield* s.call("list_schedules", { book });
        expect(left.map((each) => each.id)).toEqual([healthy]);
      }),
  );

  const storeAmount = (condition: string) => {
    const before = stored();
    expect(before.conditions).toContain(PLAIN_AMOUNT);
    store({ ...before, conditions: before.conditions.replace(PLAIN_AMOUNT, condition) });
  };

  it.effect.each(mismatched)("posts and shows the amount as its value reads: $name", (each) =>
    Effect.gen(function* postsAsItsValueReads() {
      storeAmount(each.condition);
      expect(yield* s.run("get_schedule", { book, id: odd })).toMatchObject({
        amount: each.amount,
      });
      expect(yield* s.run("list_schedules", { book })).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: odd, amount: each.amount })]),
      );
      yield* s.call("run_schedules", { book });
      yield* s.call("run_schedules", { book });
      expect(yield* posted(odd)).toEqual([each.posts]);
      expect(yield* posted(healthy)).toEqual([-5000]);
    }),
  );

  it.effect("does not post half a range", () =>
    Effect.gen(function* doesNotPostHalfARange() {
      storeAmount(halfRange);
      yield* s.call("run_schedules", { book });
      expect(yield* posted(odd)).toEqual([]);
      expect(yield* posted(healthy)).toEqual([-5000]);
    }),
  );

  it.effect("clearing the payee does not drop what it cannot read", () =>
    Effect.gen(function* clearingThePayee() {
      makeOdd(present(oddRules[0]));
      const before = stored();
      const error = yield* s.fails("update_schedule", { book, id: odd, payee: null });
      expect(error._tag).toBe("InvalidRequest");
      expect(stored()).toEqual(before);
    }),
  );

  it.effect("a readable rule with a text amount takes a new amount and then posts it", () =>
    Effect.gen(function* takesANewAmount() {
      makeOdd(present(oddRules.find((rule) => rule.name === "an amount that is text")));
      yield* s.call("update_schedule", { book, id: odd, amount: -1600 });
      yield* s.call("run_schedules", { book });
      expect(yield* posted(odd)).toEqual([-1600]);
      expect(yield* posted(healthy)).toEqual([-5000]);
    }),
  );
});
