import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { Schema } from "effect";
import { InvalidRequest } from "@reeve/contract";
import { ACTION_OPS } from "../src/rules/action.ts";
import { validRule } from "../src/rules/store.ts";
import { scratch } from "./helpers.ts";
import type { RuleAction } from "./helpers.ts";

const RECURRENCES = ["daily", "weekly", "monthly", "yearly"].flatMap((frequency) =>
  [1, 12, 99_999].flatMap((interval) =>
    [
      [],
      [{ type: "day", value: 31 }],
      [{ type: "day", value: "29" }],
      [{ type: "MO", value: -5 }],
    ].map((patterns) => ({ start: "2024-02-29", frequency, interval, patterns })),
  ),
);

const VALUES: readonly Schema.Json[] = [
  null,
  "",
  "a",
  "(",
  "#",
  "2024-02-30",
  "2024-02",
  "2024-02-29",
  0,
  -1.5,
  1e300,
  true,
  {},
  { toString: 1 },
  { num1: 1, num2: 2 },
  { num1: "1", num2: 2 },
  [],
  ["a", null],
  [{ toString: 1 }],
  ...RECURRENCES,
];

const OPS = [
  "is",
  "isNot",
  "isapprox",
  "isbetween",
  "oneOf",
  "notOneOf",
  "contains",
  "doesNotContain",
  "matches",
  "hasTags",
  "hasAnyTag",
  "gt",
  "gte",
  "lt",
  "lte",
  "onBudget",
  "offBudget",
];

const FIELDS = ["date", "amount", "payee", "payee_name", "imported_payee", "notes", "cleared"];

const DATES = ["1000-01-01", "2024-02-29", "2026-12-30", "9999-12-31"];

const transactionOn = (date: string) => ({
  date,
  account: "a",
  amount: -500,
  payee: "p",
  payee_name: "Shop",
  imported_payee: null,
  notes: "a #a",
  category: null,
  cleared: true,
});

const plain = { stage: "default", conditionsOp: "and", conditions: [], actions: [] } as const;

const accepted = (rule: Pick<Parameters<typeof validRule>[0], "conditions" | "actions">) => {
  try {
    return [validRule({ ...plain, ...rule })];
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidRequest);
    return [];
  }
};

describe("a rule reeve accepts", () => {
  it.each(FIELDS)("never throws while matching on %s", (field) => {
    const taken = OPS.flatMap((op) =>
      VALUES.flatMap((value) => accepted({ conditions: [{ op, field, value }], actions: [] })),
    );
    expect(taken.length).toBeGreaterThan(0);
    for (const rule of taken) {
      for (const date of DATES) {
        expect(rule.evalConditions(transactionOn(date))).toBeTypeOf("boolean");
      }
    }
  });

  it.each(ACTION_OPS)("never throws while acting with %s", (op) => {
    const taken = [...FIELDS, "account", "category"].flatMap((field) =>
      VALUES.flatMap((value) =>
        [undefined, 0, 1, 1e9].flatMap((splitIndex) =>
          accepted({
            conditions: [],
            actions: [{ op, field, value, splitIndex, method: "fixed-amount" }],
          }),
        ),
      ),
    );
    expect(taken.length).toBeGreaterThan(0);
    for (const rule of taken) {
      const { amount, date } = {
        ...transactionOn("2026-12-30"),
        ...rule.execActions(transactionOn("2026-12-30")),
      };
      expect(amount).toSatisfy(Number.isSafeInteger);
      expect(date).toMatch(/^\d{4}-\d\d-\d\d$/u);
    }
  });
});

const COMPUTED: readonly (readonly [string, RuleAction, number, string])[] = [
  [
    "a third of the amount",
    { op: "set", field: "amount", value: null, template: "{{div amount 3}}" },
    -167,
    "2026-12-30",
  ],
  [
    "an endless amount",
    { op: "set", field: "amount", value: null, template: "{{div 1 0}}" },
    -500,
    "2026-12-30",
  ],
  [
    "an amount past counting",
    { op: "set", field: "amount", value: null, formula: "=1e300" },
    -500,
    "2026-12-30",
  ],
  [
    "a day past year 9999",
    { op: "set", field: "date", value: null, formula: '="99999-01-01"' },
    -500,
    "2026-12-30",
  ],
  [
    "a template that breaks on a text",
    { op: "set", field: "notes", value: null, template: '{{regex notes "(" "a"}}' },
    -500,
    "2026-12-30",
  ],
  [
    "a split amount without one",
    { op: "set-split-amount", splitIndex: 0, method: "fixed-amount" },
    -500,
    "2026-12-30",
  ],
];

it.effect.each(COMPUTED)(
  "%s leaves a transaction the register can show",
  ([, action, amount, date]) =>
    Effect.gen(function* leavesATransaction() {
      const s = yield* scratch;
      const account = (yield* s.call("create_account", { name: "Cash", type: "asset" })).id;
      yield* s.call("create_rule", {
        conditions: [{ op: "lt", field: "amount", value: 0 }],
        actions: [action],
      });
      yield* s.call("create_transaction", {
        date: "2026-12-30",
        account,
        amount: -500,
        notes: "x",
      });
      expect((yield* s.call("list_transactions")).rows).toMatchObject([{ amount, date }]);
    }),
);
