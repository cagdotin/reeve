import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, inBook, present } from "./helpers.ts";
import type {
  BookInput,
  LooseInput,
  Output,
  Overrides,
  RuleAction,
  RuleCondition,
  Scratch,
} from "./helpers.ts";

const expectCategoryRule = (
  rule: Output<"list_rules">[number] | undefined,
  category: string,
  payee: string | null,
) => {
  expect(present(rule).conditions).toEqual([{ op: "is", field: "payee", value: payee }]);
  expect(present(rule).actions).toEqual([{ op: "set", field: "category", value: category }]);
};

const valueOf = (item: RuleCondition | RuleAction | undefined) =>
  item !== undefined && "value" in item ? item.value : undefined;

const fieldOf = (item: RuleCondition | RuleAction | undefined) =>
  item !== undefined && "field" in item ? item.field : undefined;

const byId = (a: string, b: string) => a.localeCompare(b);

const categoryOf = (tx: Output<"get_transaction">) =>
  tx.postings.length === 2 ? present(tx.postings[1]).accountId : undefined;

describe("Actual's transaction-rules.test.ts and formula-action-integration.test.ts, adapted to reeve's operations: rules run on register entries (create_transaction, run_rules, apply_rules).", () => {
  let s: Scratch;
  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
    }),
  );

  const setup = Effect.fnUntraced(function* setup() {
    const book = (yield* s.call("create_book", { name: "Test" })).id;
    const groups = yield* s.call("list_categories", { book });
    const [usual] = groups;
    const food = present(present(usual).categories.find((c) => c.name === "Food")).id;
    const bills = present(present(usual).categories.find((c) => c.name === "Bills")).id;
    const checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    const call = inBook(
      () => s,
      () => book,
    );
    const fails = (name: string, input: LooseInput = {}) => s.fails(name, { book, ...input });
    const payee = Effect.fnUntraced(function* payee(name: string) {
      return (yield* call("create_payee", { name })).id;
    });
    const rule = (input: BookInput<"create_rule">) => call("create_rule", input);
    const add = (input: Overrides<"create_transaction", "account" | "date" | "amount">) =>
      call("create_transaction", { account: checking, date: "2020-08-11", amount: -50, ...input });
    const run = (input: Overrides<"run_rules", "account" | "date" | "amount">) =>
      call("run_rules", { account: checking, date: "2020-08-11", amount: 50, ...input });
    return {
      book,
      food,
      bills,
      groupId: present(usual).id,
      checking,
      call,
      fails,
      payee,
      rule,
      add,
      run,
    };
  });

  describe("rule operations", () => {
    it.effect("validates rules", () =>
      Effect.gen(function* validatesRules() {
        const { rule, food } = yield* setup();
        const bad = [
          { conditions: [{ op: "noop", field: "date", value: "2019-05" }], actions: [] },
          { conditions: [{ op: "gt", field: "date", value: "2019-05" }], actions: [] },
          { conditions: [{ op: "is", field: "amount", value: "hello" }], actions: [] },
          { conditions: [{ op: "isbetween", field: "amount", value: 3 }], actions: [] },
          { conditions: [{ op: "oneOf", field: "notes", value: ["a"] }], actions: [] },
          { conditions: [{ op: "is", field: "cleared", value: "true" }], actions: [] },
          {
            conditions: [],
            actions: [{ op: "set", field: "notes", value: "", template: "{{#if}}" }],
          },
          { conditions: [], actions: [{ op: "set", field: "account", value: "" }] },
        ];
        for (const input of bad) {
          expect((yield* s.fails("create_rule", input))._tag).toBe("InvalidRequest");
        }
        const ok = yield* rule({
          conditions: [{ op: "is", field: "date", value: "2019-05" }],
          actions: [
            { op: "set", field: "notes", value: "Sarah" },
            { op: "set", field: "category", value: food },
          ],
        });
        expect(ok.stage).toBe("default");
        expect(ok.conditionsOp).toBe("and");
      }),
    );

    it.effect("inserts a rule that runs on new transactions", () =>
      Effect.gen(function* insertsARuleThatRunsOn() {
        const { rule, add, call, food } = yield* setup();
        const {
          recategorized,
          categorized: _,
          ...created
        } = yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "date", value: "2019-05" }],
          actions: [
            { op: "set", field: "notes", value: "Sarah" },
            { op: "set", field: "category", value: food },
          ],
        });
        expect(recategorized).toEqual([]);
        expect(yield* call("list_rules")).toEqual([created]);
        expect(yield* call("get_rule", { id: created.id })).toEqual(created);
        const tx = yield* add({ date: "2019-05-10", notes: "" });
        expect(tx.date).toBe("2019-05-10");
        expect(tx.notes).toBe("Sarah");
        expect(categoryOf(tx)).toBe(food);
        const other = yield* add({ date: "2019-06-10" });
        expect(other.notes).toBe(null);
      }),
    );

    it.effect("updates a rule", () =>
      Effect.gen(function* updatesARule() {
        const { rule, run, call, food, bills } = yield* setup();
        const { id } = yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "imported_payee", value: "kroger" }],
          actions: [
            { op: "set", field: "notes", value: "Sarah" },
            { op: "set", field: "category", value: food },
          ],
        });
        let entry = yield* run({ importedPayee: "Kroger", notes: "" });
        expect(present(entry).importedPayee).toBe("Kroger");
        expect(present(entry).notes).toBe("Sarah");
        expect(present(entry).category).toBe(food);
        yield* call("update_rule", {
          id,
          actions: [{ op: "set", field: "category", value: bills }],
        });
        entry = yield* run({ importedPayee: "Kroger", notes: "" });
        expect(present(entry).notes).toBe("");
        expect(present(entry).category).toBe(bills);
        yield* call("update_rule", {
          id,
          conditions: [{ op: "is", field: "imported_payee", value: "ABC" }],
        });
        entry = yield* run({ importedPayee: "ABC", notes: "" });
        expect(present(entry).category).toBe(bills);
        expect(present(yield* run({ importedPayee: "Kroger" })).category).toBe(null);
        expect(yield* call("list_rules")).toHaveLength(1);
        expect((yield* s.fails("update_rule", { id: "nope" }))._tag).toBe("NotFound");
      }),
    );

    it.effect("deletes rules", () =>
      Effect.gen(function* deletesRules() {
        const { rule, run, call, payee, food } = yield* setup();
        const kroger = yield* payee("Kroger");
        const { id } = yield* rule({
          conditions: [{ op: "is", field: "payee", value: kroger }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        expect(present(yield* run({ payee: "Kroger" })).category).toBe(food);
        expect(yield* call("delete_rules", { ids: [id] })).toEqual({ deleted: [id], kept: [] });
        expect(yield* call("list_rules")).toEqual([]);
        expect(present(yield* run({ payee: "Kroger" })).category).toBe(null);
      }),
    );

    it.effect("matches payee rules after a pre rule's formula sets the payee name", () =>
      Effect.gen(function* matchesPayeeRulesAfterAPre() {
        const { rule, run, payee, food } = yield* setup();
        const amazon = yield* payee("Amazon");
        yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "imported_payee", value: "AMZN MKTP" }],
          actions: [{ op: "set", field: "payee_name", value: null, formula: '="Amazon"' }],
        });
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: amazon }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        const entry = yield* run({ importedPayee: "AMZN MKTP" });
        expect(present(entry).payee).toBe("Amazon");
        expect(present(entry).category).toBe(food);
      }),
    );

    it.effect("creates the payee a rule names when the transaction is written", () =>
      Effect.gen(function* createsThePayeeARuleNames() {
        const { rule, add, call } = yield* setup();
        yield* rule({
          conditions: [{ op: "contains", field: "payee_name", value: "lowes" }],
          actions: [{ op: "set", field: "payee_name", value: "Lowe's" }],
        });
        const tx = yield* add({ payee: "LOWES #123" });
        expect(tx.payee).toBe("Lowe's");
        expect((yield* call("list_payees")).map((p) => p.name)).toContain("Lowe's");
      }),
    );

    it.effect("runs every rule in each stage, pre then default then post", () =>
      Effect.gen(function* runsEveryRuleInEachStage() {
        const { rule, run, payee } = yield* setup();
        const ids = yield* Effect.forEach(
          ["kroger", "kroger1", "kroger2", "kroger3", "kroger4"],
          payee,
          { concurrency: "unbounded" },
        );

        yield* rule({
          stage: "post",
          conditions: [{ op: "oneOf", field: "payee", value: ids }],
          actions: [{ op: "set", field: "notes", value: "got it2" }],
        });
        yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "imported_payee", value: "123 kroger" }],
          actions: [{ op: "set", field: "payee", value: ids[3] }],
        });
        yield* rule({
          conditions: [{ op: "contains", field: "imported_payee", value: "kroger" }],
          actions: [{ op: "set", field: "payee", value: ids[4] }],
        });
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: ids[4] }],
          actions: [{ op: "set", field: "notes", value: "got it" }],
        });
        expect(
          yield* run({ importedPayee: "123 kroger", date: "2020-08-11", amount: 50 }),
        ).toMatchObject({
          date: "2020-08-11",
          importedPayee: "123 kroger",
          payee: "kroger4",
          amount: 50,
          notes: "got it2",
        });
      }),
    );

    it.effect("matches 'payee is nothing' and 'category is nothing'", () =>
      Effect.gen(function* matchesPayeeIsNothingAndCategory() {
        const { rule, run } = yield* setup();
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: null }],
          actions: [{ op: "set", field: "notes", value: "no payee" }],
        });
        expect(present(yield* run({ importedPayee: "kroger" })).notes).toBe("no payee");
        expect(present(yield* run({ payee: "Someone" })).notes).toBe(null);
        yield* rule({
          conditions: [{ op: "is", field: "category", value: null }],
          actions: [{ op: "append-notes", value: "; no category" }],
        });
        expect(present(yield* run({})).notes).toBe("no payee; no category");
      }),
    );

    it.effect("matches the category group, also of a category set earlier in the chain", () =>
      Effect.gen(function* matchesTheCategoryGroupAlsoOf() {
        const { rule, run, payee, food, bills, groupId, call } = yield* setup();
        const other = yield* call("create_category_group", { name: "Fun" });
        const movies = (yield* call("create_category", { name: "Movies", groupId: other.id })).id;
        yield* rule({
          stage: "post",
          conditions: [{ op: "is", field: "category_group", value: groupId }],
          actions: [{ op: "set", field: "notes", value: "bills-matched" }],
        });
        expect(present(yield* run({ category: bills, notes: "" })).notes).toBe("bills-matched");
        expect(present(yield* run({ category: movies, notes: "" })).notes).toBe("");
        const power = yield* payee("Power Co");
        yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "payee", value: power }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        const entry = yield* run({ payee: "Power Co", notes: "" });
        expect(present(entry).category).toBe(food);
        expect(present(entry).notes).toBe("bills-matched");
      }),
    );

    it.effect("orders rules by stage and specificity, and lists a payee's rules", () =>
      Effect.gen(function* ordersRulesByStageAndSpecificity() {
        const { rule, call, payee, food } = yield* setup();
        const kroger = yield* payee("kroger");
        const contains = yield* rule({
          conditions: [{ op: "contains", field: "notes", value: "sar" }],
          actions: [],
        });

        const exact = yield* rule({
          conditions: [{ op: "is", field: "payee", value: kroger }],
          actions: [{ op: "set", field: "category", value: food }],
        });

        const mixed = yield* rule({
          conditions: [
            { op: "is", field: "notes", value: "James" },
            { op: "gt", field: "amount", value: 5 },
          ],
          actions: [],
        });
        const post = yield* rule({ stage: "post", conditions: [], actions: [] });
        const pre = yield* rule({
          stage: "pre",
          conditions: [{ op: "is", field: "notes", value: "x" }],
          actions: [{ op: "set", field: "payee", value: kroger }],
        });

        expect((yield* call("list_rules")).map((r) => r.id)).toEqual([
          pre.id,
          contains.id,
          mixed.id,
          exact.id,
          post.id,
        ]);
        expect((yield* call("list_rules", { payee: kroger })).map((r) => r.id)).toEqual([
          pre.id,
          exact.id,
        ]);
      }),
    );
  });

  describe("conditions", () => {
    it.effect("matches amounts, inflow and outflow, budget and recurring dates", () =>
      Effect.gen(function* matchesAmountsInflowAndOutflowBudget() {
        const { rule, run, call } = yield* setup();
        const savings = (yield* call("create_account", { name: "Brokerage", onBudget: false })).id;
        yield* rule({
          conditions: [{ op: "gt", field: "amount_outflow", value: 1000 }],
          actions: [{ op: "append-notes", value: "big-out" }],
        });
        yield* rule({
          conditions: [
            { op: "isbetween", field: "amount_inflow", value: { num1: 100, num2: 200 } },
          ],
          actions: [{ op: "append-notes", value: "small-in" }],
        });
        yield* rule({
          conditions: [{ op: "isapprox", field: "amount", value: -2000 }],
          actions: [{ op: "append-notes", value: "~20" }],
        });
        yield* rule({
          conditions: [{ op: "offBudget", field: "account", value: null }],
          actions: [{ op: "append-notes", value: "off" }],
        });
        yield* rule({
          conditions: [
            {
              op: "is",
              field: "date",
              value: { start: "2020-01-15", frequency: "monthly", interval: 1 },
            },
          ],
          actions: [{ op: "append-notes", value: "monthly" }],
        });
        expect(present(yield* run({ amount: -2100 })).notes).toBe("big-out~20");
        expect(present(yield* run({ amount: 2100 })).notes).toBe(null);
        expect(present(yield* run({ amount: 150 })).notes).toBe("small-in");
        expect(present(yield* run({ amount: 150, account: savings })).notes).toBe("offsmall-in");
        expect(present(yield* run({ amount: 1, date: "2020-03-15" })).notes).toBe("monthly");
      }),
    );

    it.effect("matches text: matches, oneOf, hasTags", () =>
      Effect.gen(function* matchesTextMatchesOneofHastags() {
        const { rule, run } = yield* setup();
        yield* rule({
          conditions: [{ op: "matches", field: "imported_payee", value: "^amzn\\s+\\d+$" }],
          actions: [{ op: "set", field: "payee_name", value: "Amazon" }],
        });
        yield* rule({
          conditions: [{ op: "hasTags", field: "notes", value: "#trip" }],
          actions: [{ op: "prepend-notes", value: "[travel] " }],
        });
        yield* rule({
          conditions: [{ op: "oneOf", field: "payee_name", value: ["Amazon", "Ebay"] }],
          actions: [{ op: "set", field: "cleared", value: true }],
        });
        const entry = yield* run({ importedPayee: "AMZN 123", notes: "souvenir #trip" });
        expect(entry).toMatchObject({
          payee: "Amazon",
          notes: "[travel] souvenir #trip",
          cleared: true,
        });
        expect(present(yield* run({ notes: "#tripping" })).notes).toBe("#tripping");
      }),
    );
  });

  describe("actions", () => {
    it.effect("splits with fixed amounts, percents and the remainder", () =>
      Effect.gen(function* splitsWithFixedAmountsPercentsAnd() {
        const { rule, add, food, bills } = yield* setup();
        yield* rule({
          conditions: [{ op: "is", field: "notes", value: "split me" }],
          actions: [
            { op: "set-split-amount", splitIndex: 1, method: "fixed-amount", value: -1000 },
            { op: "set", field: "category", value: food, splitIndex: 1 },
            { op: "set-split-amount", splitIndex: 2, method: "fixed-percent", value: 50 },
            { op: "set", field: "category", value: bills, splitIndex: 2 },
            { op: "set", field: "notes", value: "rest", splitIndex: 3 },
            { op: "set-split-amount", splitIndex: 3, method: "remainder" },
          ],
        });
        const tx = yield* add({ amount: -5000, notes: "split me" });
        expect(tx.postings.map((p) => p.amount)).toEqual([-5000, 1000, 2000, 2000]);
        expect(present(tx.postings[1]).accountId).toBe(food);
        expect(present(tx.postings[2]).accountId).toBe(bills);
        expect(present(tx.postings[3]).memo).toBe("rest");
      }),
    );

    it.effect("keeps a split that does not add up balanced with an uncategorized line", () =>
      Effect.gen(function* keepsASplitThatDoesNot() {
        const { rule, run, food } = yield* setup();
        yield* rule({
          conditions: [{ op: "is", field: "notes", value: "split me" }],
          actions: [
            { op: "set-split-amount", splitIndex: 1, method: "fixed-amount", value: -1000 },
            { op: "set", field: "category", value: food, splitIndex: 1 },
          ],
        });
        const entry = yield* run({ amount: -3000, notes: "split me" });
        expect(present(entry).splits).toEqual([
          { category: food, amount: -1000, memo: null },
          { category: null, amount: -2000 },
        ]);
      }),
    );

    it.effect("links schedules, deletes transactions, and templates", () =>
      Effect.gen(function* linksSchedulesDeletesTransactionsAndTemplates() {
        const { rule, run, fails, checking } = yield* setup();
        yield* rule({
          conditions: [{ op: "is", field: "imported_payee", value: "gym" }],
          actions: [{ op: "link-schedule", value: "schedule-1" }],
        });
        yield* rule({
          conditionsOp: "or",
          conditions: [
            { op: "is", field: "imported_payee", value: "spam" },
            { op: "is", field: "notes", value: "spam" },
          ],
          actions: [{ op: "delete-transaction" }],
        });
        yield* rule({
          conditions: [{ op: "contains", field: "imported_payee", value: "#" }],
          actions: [
            {
              op: "set",
              field: "notes",
              value: "",
              template:
                '{{regex imported_payee "/#(\\d+)/" "no. $1"}} on {{format date \'MMM d\'}}',
            },
            { op: "set", field: "date", value: "", template: "{{addDays date 3}}" },
          ],
        });
        expect(present(yield* run({ importedPayee: "gym" })).scheduleId).toBe("schedule-1");
        expect(yield* run({ importedPayee: "spam" })).toBe(null);
        const refused = yield* fails("create_transaction", {
          account: checking,
          date: "2020-01-01",
          amount: 1,
          notes: "spam",
        });
        expect(refused._tag).toBe("InvalidRequest");
        const templated = yield* run({ importedPayee: "shop #42", date: "2020-02-27" });
        expect(present(templated).notes).toBe("shop no. 42 on Feb 27");
        expect(present(templated).date).toBe("2020-03-01");
      }),
    );

    it.effect("sees the running balance in templates and formulas", () =>
      Effect.gen(function* seesTheRunningBalanceInTemplates() {
        const { rule, run, call, checking } = yield* setup();
        yield* call("create_transaction", { account: checking, date: "2020-01-01", amount: 1000 });
        yield* call("create_transaction", { account: checking, date: "2020-01-02", amount: 2500 });
        yield* call("create_transaction", { account: checking, date: "2020-01-05", amount: 9999 });
        yield* rule({
          conditions: [{ op: "contains", field: "imported_payee", value: "kroger" }],
          actions: [{ op: "set", field: "notes", value: "", template: "Balance: {{balance}}" }],
        });
        yield* rule({
          conditions: [{ op: "contains", field: "imported_payee", value: "aldi" }],
          actions: [
            {
              op: "set",
              field: "notes",
              value: null,
              formula: '=FORMATCURRENCY(BALANCE_OF("Checking"))',
            },
          ],
        });
        expect(present(yield* run({ importedPayee: "kroger", date: "2020-01-03" })).notes).toBe(
          "Balance: 3500",
        );
        expect(present(yield* run({ importedPayee: "aldi", date: "2020-01-03" })).notes).toBe(
          "$35.00",
        );
      }),
    );
  });

  describe("formulas", () => {
    const cases: [
      string,
      "notes" | "amount" | "date",
      Overrides<"run_rules", "account" | "date" | "amount">,
      string,
    ][] = [
      [
        '=CONCATENATE("Interest: ", FORMATCURRENCY(amount * 0.05))',
        "notes",
        { amount: 100_000 },
        "Interest: $50.00",
      ],
      [
        '=IF(amount > 0, "Income", IF(ABS(amount) > 100, "Large Expense", IF(ABS(amount) > 50, "Medium Expense", "Small Expense")))',
        "notes",
        { amount: -5000 },
        "Small Expense",
      ],
      ["=RIGHT(imported_payee, 4)", "notes", { importedPayee: "Card ending 1234" }, "1234"],
      [
        "=PROPER(TRIM(imported_payee))",
        "notes",
        { importedPayee: "  joe's   diner " },
        "Joe'S Diner",
      ],
      ["=ROUND(amount * 0.333, 2)", "amount", { amount: -10_000 }, "-3330"],
      ["=CEILING(ABS(amount), 5)", "notes", { amount: -1234 }, "15"],
      [
        '=YEAR(date) & "-" & MONTH(date) & "-" & DAY(date)',
        "notes",
        { date: "2024-03-15" },
        "2024-3-15",
      ],
      ['=TEXT(EOMONTH(date, 0), "YYYY-MM-DD")', "date", { date: "2024-02-10" }, "2024-02-29"],
      [
        '=SWITCH(imported_payee, "A", "one", "B", "two", "other")',
        "notes",
        { importedPayee: "B" },
        "two",
      ],
      ['=IFERROR(1/0, "safe")', "notes", {}, "safe"],
      ['=CHOOSE(2, "a", "b", "c")', "notes", {}, "b"],
      ["=FORMATNUMBER(1234567.891, 1)", "notes", {}, "1,234,567.9"],
    ];

    it.effect.each(cases)("%s", ([formula, field, entry, expected]) =>
      Effect.gen(function* body() {
        const { rule, run } = yield* setup();
        yield* rule({
          conditions: [{ op: "gte", field: "date", value: "2000-01-01" }],
          actions: [{ op: "set", field, value: null, formula }],
        });
        const result = yield* run({ date: "2024-01-01", ...entry });
        expect(String(present(result)[field])).toBe(expected);
      }),
    );
  });

  describe("existing transactions", () => {
    const seed = Effect.fnUntraced(function* seed() {
      const env = yield* setup();
      const { call, checking, food, payee } = env;
      const kroger = yield* payee("kroger");
      const lowes = yield* payee("lowes");
      const make = (input: Overrides<"create_transaction", "account">) =>
        call("create_transaction", { account: checking, ...input });
      const t1 = yield* make({
        date: "2020-10-01",
        payee: "kroger",
        category: food,
        notes: "barr",
        amount: 353,
      });
      const t2 = yield* make({ date: "2020-10-15", payee: "kroger", notes: "fooo", amount: 453 });
      const t3 = yield* make({
        date: "2020-10-15",
        payee: "lowes",
        notes: "FooO #tag",
        amount: -322,
      });
      const t4 = yield* make({ date: "2020-10-16", payee: "lowes", amount: 101 });
      const t5 = yield* make({
        date: "2020-10-16",
        payee: "lowes",
        category: food,
        notes: "",
        amount: 124,
      });
      const ids = { "1": t1.id, "2": t2.id, "3": t3.id, "4": t4.id, "5": t5.id };
      const names = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
      const matching = Effect.fnUntraced(function* matching(conditions: readonly RuleCondition[]) {
        const page = yield* call("preview_rule", { conditions });
        return page.rows
          .map((row) => present(names[row.transactionId]))
          .toSorted((a: string, b: string) => a.localeCompare(b));
      });
      return { ...env, ids, kroger, lowes, matching };
    });

    it.effect("previews what conditions match", () =>
      Effect.gen(function* previewsWhatConditionsMatch() {
        const { matching, lowes, food } = yield* seed();
        expect(yield* matching([{ field: "date", op: "is", value: "2020-10-15" }])).toEqual([
          "2",
          "3",
        ]);
        expect(yield* matching([{ field: "payee", op: "is", value: lowes }])).toEqual([
          "3",
          "4",
          "5",
        ]);
        expect(yield* matching([{ field: "amount", op: "is", value: 353 }])).toEqual(["1"]);
        expect(yield* matching([{ field: "notes", op: "is", value: "FooO" }])).toEqual(["2"]);
        expect(yield* matching([{ field: "notes", op: "contains", value: "oo" }])).toEqual([
          "2",
          "3",
        ]);
        expect(yield* matching([{ field: "notes", op: "is", value: "" }])).toEqual(["4", "5"]);
        expect(yield* matching([{ field: "amount", op: "gt", value: 300 }])).toEqual(["1", "2"]);
        expect(
          yield* matching([
            { field: "amount", op: "gt", value: 400 },
            { field: "amount", op: "lt", value: 500 },
          ]),
        ).toEqual(["2"]);
        expect(
          yield* matching([
            { field: "amount_inflow", op: "gt", value: 300 },
            { field: "amount_inflow", op: "lt", value: 400 },
          ]),
        ).toEqual(["1"]);
        expect(yield* matching([{ field: "amount_inflow", op: "gt", value: -1000 }])).toEqual([
          "1",
          "2",
          "4",
          "5",
        ]);
        expect(yield* matching([{ field: "amount_outflow", op: "gt", value: 300 }])).toEqual(["3"]);
        expect(yield* matching([{ field: "date", op: "gt", value: "2020-10-10" }])).toEqual([
          "2",
          "3",
          "4",
          "5",
        ]);
        expect(yield* matching([{ field: "category", op: "is", value: null }])).toEqual([
          "2",
          "3",
          "4",
        ]);
        expect(yield* matching([{ field: "category", op: "isNot", value: null }])).toEqual([
          "1",
          "5",
        ]);
        expect(yield* matching([{ field: "category", op: "is", value: food }])).toEqual(["1", "5"]);
        expect(yield* matching([{ field: "payee", op: "contains", value: "LOW" }])).toEqual([
          "3",
          "4",
          "5",
        ]);
        expect(yield* matching([{ field: "notes", op: "hasTags", value: "#tag" }])).toEqual(["3"]);
        expect(yield* matching([{ field: "payee", op: "oneOf", value: [] }])).toEqual([]);
      }),
    );

    it.effect("previews a rule's matches by its id, with the register rows", () =>
      Effect.gen(function* previewsARuleSMatchesBy() {
        const { rule, call, kroger } = yield* seed();
        const { id } = yield* rule({
          conditions: [{ field: "payee", op: "is", value: kroger }],
          actions: [{ op: "set", field: "notes", value: "K" }],
        });
        const page = yield* call("preview_rule", { rule: id, limit: 1 });
        expect(page.total).toBe(2);
        expect(page.rows).toHaveLength(1);
        expect(present(page.rows[0]).payee).toBe("kroger");
      }),
    );

    it.effect("applies a rule's actions to what it matches, or to transactions by id", () =>
      Effect.gen(function* appliesARuleSActionsTo() {
        const { rule, call, kroger, ids, bills } = yield* seed();
        const { id } = yield* rule({
          conditions: [{ field: "payee", op: "is", value: kroger }],
          actions: [
            { op: "set", field: "notes", value: "K" },
            { op: "set", field: "category", value: bills },
          ],
        });
        const result = yield* call("apply_rules", { rule: id });
        expect(result.updated.map((tx) => tx.id).toSorted(byId)).toEqual(
          [ids["1"], ids["2"]].toSorted(byId),
        );
        for (const tx of result.updated) {
          expect(tx.notes).toBe("K");
          expect(categoryOf(tx)).toBe(bills);
        }
        const byIds = yield* call("apply_rules", { rule: id, ids: [ids["4"]] });
        expect(present(byIds.updated[0]).notes).toBe("K");
        const adHoc = yield* call("apply_rules", {
          ids: [ids["5"]],
          actions: [{ op: "delete-transaction" }],
        });
        expect(adHoc).toEqual({ updated: [], deleted: [ids["5"]] });
      }),
    );

    it.effect("runs every rule on existing transactions, by ids or conditions", () =>
      Effect.gen(function* runsEveryRuleOnExistingTransactions() {
        const { rule, call, lowes, ids } = yield* seed();
        yield* rule({
          conditions: [{ field: "payee", op: "is", value: lowes }],
          actions: [{ op: "append-notes", value: "!" }],
        });
        const result = yield* call("apply_rules", { ids: [ids["1"], ids["3"]] });
        expect(result.updated.map((tx) => [tx.id, tx.notes])).toEqual([[ids["3"], "FooO #tag!"]]);
        const filtered = yield* call("apply_rules", {
          conditions: [{ field: "amount", op: "gt", value: 100 }],
        });
        expect(filtered.updated.map((tx) => tx.notes)).toEqual(["!", "!"]);
        expect((yield* s.fails("apply_rules", {}))._tag).toBe("InvalidRequest");
      }),
    );

    it.effect("applying one rule renames the payee, not only sets the category", () =>
      Effect.gen(function* appliesEveryAction() {
        const { rule, add, call, bills, checking, payee } = yield* setup();
        const grocer = yield* payee("Corner Grocer");
        yield* add({ payee: "Corner Grocer" });
        const made = yield* rule({
          conditions: [{ field: "payee", op: "is", value: grocer }],
          actions: [
            { op: "set", field: "payee_name", value: "Grocer" },
            { op: "set", field: "category", value: bills },
          ],
          recategorize: false,
        });
        yield* call("apply_rules", { rule: made.id });
        const { rows } = yield* call("list_transactions", { account: checking });
        expect(rows.map((row) => row.payee)).toEqual(["Grocer"]);
      }),
    );

    it.effect("undoes applying rules in one step", () =>
      Effect.gen(function* undoesApplyingRulesInOneStep() {
        const { rule, call, lowes, ids } = yield* seed();
        yield* rule({
          conditions: [{ field: "payee", op: "is", value: lowes }],
          actions: [{ op: "set", field: "notes", value: "changed" }],
        });
        yield* call("apply_rules", { conditions: [{ field: "payee", op: "is", value: lowes }] });
        yield* call("undo");
        expect((yield* call("get_transaction", { id: ids["3"] })).notes).toBe("FooO #tag");
      }),
    );
  });

  describe("payee renaming", () => {
    it.effect("adds imported names to the pre rule that renames to the payee", () =>
      Effect.gen(function* addsImportedNamesToThePre() {
        const { call, payee, run } = yield* setup();
        const amazon = yield* payee("Amazon");
        const first = yield* call("create_payee_rename_rule", {
          fromNames: ["AMZN 1"],
          to: amazon,
        });
        expect(first.stage).toBe("pre");
        const second = yield* call("create_payee_rename_rule", {
          fromNames: ["AMZN 2", "", "AMZN 1"],
          to: amazon,
        });
        expect(second.id).toBe(first.id);
        expect(present(second.conditions[0]).value).toEqual(
          ["amzn 1", "amzn 2"].map((n) => n.toUpperCase()),
        );
        expect(present(yield* run({ importedPayee: "amzn 2" })).payee).toBe("Amazon");
      }),
    );
  });

  describe("learning categories", () => {
    const learn = Effect.fnUntraced(function* learn() {
      const env = yield* setup();
      const { call, checking, food, bills } = env;
      const groups = yield* call("list_categories");
      const beer = present(
        present(groups[0]).categories.find((c) => c.id !== food && c.id !== bills),
      ).id;
      const enter = Effect.fnUntraced(function* enter(
        payee: string | null,
        category: string,
        date: BookInput<"create_transaction">["date"] = "2016-12-01",
      ) {
        const tx = yield* call("create_transaction", {
          account: checking,
          date,
          amount: -100,
          payee,
        });
        return yield* call("update_transaction", { id: tx.id, account: checking, category });
      });
      const categoryRules = Effect.fnUntraced(function* categoryRules() {
        return (yield* call("list_rules")).filter((r) => fieldOf(r.actions[0]) === "category");
      });
      const relearn = (...ids: readonly string[]) =>
        Effect.forEach(ids, (id) => call("update_payee", { id, learnCategories: true }), {
          concurrency: "unbounded",
        });
      return { ...env, beer, enter, categoryRules, relearn };
    });

    it.effect("creates a rule once a payee gets the same category three times", () =>
      Effect.gen(function* createsARuleOnceAPayee() {
        const { enter, categoryRules, food, call } = yield* learn();
        yield* enter("foo", food);
        yield* enter("foo", food);
        expect(yield* categoryRules()).toEqual([]);
        const tx = yield* enter("foo", food);
        const [rule] = yield* categoryRules();
        expectCategoryRule(rule, food, tx.payeeId);
        const next = yield* call("create_transaction", {
          account: present((yield* call("list_accounts"))[0]).id,
          date: "2016-12-02",
          amount: -1,
          payee: "foo",
        });

        expect(
          present(next.postings[1]).accountId,
          "A new transaction for the payee now gets the category by itself.",
        ).toBe(food);
      }),
    );

    it.effect("leaves an existing rule alone when the category is ambiguous", () =>
      Effect.gen(function* leavesAnExistingRuleAloneWhen() {
        const { enter, categoryRules, food, beer, bills, rule, payee } = yield* learn();
        const foo = yield* payee("foo");
        yield* enter("foo", food);
        yield* enter("foo", beer);
        yield* enter("foo", beer);
        expect(yield* categoryRules()).toEqual([]);
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: bills }],
        });
        yield* enter("foo", food);
        const rules = yield* categoryRules();
        expect(rules).toHaveLength(1);
        expectCategoryRule(rules[0], bills, foo);
      }),
    );

    it.effect("updates an existing rule", () =>
      Effect.gen(function* updatesAnExistingRule() {
        const { enter, categoryRules, food, beer, rule, payee, relearn } = yield* learn();
        const foo = yield* payee("foo");
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: beer }],
        });
        yield* relearn(foo);
        yield* enter("foo", food);
        yield* enter("foo", food);
        expectCategoryRule((yield* categoryRules())[0], beer, foo);
        yield* enter("foo", food);
        const rules = yield* categoryRules();
        expect(rules).toHaveLength(1);
        expectCategoryRule(rules[0], food, foo);
      }),
    );

    it.effect("works with multiple payees", () =>
      Effect.gen(function* worksWithMultiplePayees() {
        const { enter, categoryRules, food, bills, rule, payee } = yield* learn();
        const foo = yield* payee("foo");
        const bar = yield* payee("bar");
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        for (let i = 0; i < 3; i += 1) {
          yield* enter("bar", bills, "2016-12-03");
        }
        const rules = yield* categoryRules();
        expect(rules).toHaveLength(2);
        expectCategoryRule(
          rules.find((r) => present(r.conditions[0]).value === foo),
          food,
          foo,
        );
        expectCategoryRule(
          rules.find((r) => present(r.conditions[0]).value === bar),
          bills,
          bar,
        );
      }),
    );

    it.effect("does not create a rule when a 'one of' rule already sets the category", () =>
      Effect.gen(function* doesNotCreateARuleWhen() {
        const { enter, categoryRules, food, rule, payee } = yield* learn();
        const foo = yield* payee("foo");
        const bar = yield* payee("bar");
        yield* rule({
          conditions: [{ op: "oneOf", field: "payee", value: [foo, bar] }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        for (let i = 0; i < 3; i += 1) {
          yield* enter("foo", food);
        }
        const rules = yield* categoryRules();
        expect(rules).toHaveLength(1);
        expect(present(present(rules[0]).conditions[0]).op).toBe("oneOf");
      }),
    );

    it.effect("creates a rule when a 'one of' rule sets another category", () =>
      Effect.gen(function* createsARuleWhenAOne() {
        const { enter, categoryRules, food, beer, rule, payee, relearn } = yield* learn();
        const foo = yield* payee("foo");
        const bar = yield* payee("bar");
        yield* rule({
          conditions: [{ op: "oneOf", field: "payee", value: [foo, bar] }],
          actions: [{ op: "set", field: "category", value: beer }],
        });
        yield* relearn(foo, bar);
        for (let i = 0; i < 3; i += 1) {
          yield* enter("foo", food);
        }
        const rules = yield* categoryRules();
        expect(rules).toHaveLength(2);
        expectCategoryRule(
          rules.find((r) => present(r.conditions[0]).op === "is"),
          food,
          foo,
        );
      }),
    );

    it.effect("updates every rule that sets the payee's category", () =>
      Effect.gen(function* updatesEveryRuleThatSetsThe() {
        const { enter, categoryRules, food, beer, bills, rule, payee, relearn } = yield* learn();
        const foo = yield* payee("foo");
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: bills }],
        });
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: null }],
          actions: [{ op: "set", field: "category", value: beer }],
        });
        yield* relearn(foo);
        for (let i = 0; i < 3; i += 1) {
          yield* enter("foo", beer, "2016-12-02");
        }
        const values = (yield* categoryRules()).map((r) => [
          valueOf(r.conditions[0]),
          valueOf(r.actions[0]),
        ]);
        expect(values).toHaveLength(3);
        expect(values).toEqual(
          expect.arrayContaining([
            [foo, beer],
            [null, beer],
          ]),
        );
        expect(values.filter(([value]) => value === foo)).toHaveLength(2);
      }),
    );

    it.effect("never learns for no payee, or a payee that does not learn", () =>
      Effect.gen(function* neverLearnsForNoPayeeOr() {
        const { enter, categoryRules, food, call, payee } = yield* learn();
        for (let i = 0; i < 3; i += 1) {
          yield* enter(null, food);
        }
        expect(yield* categoryRules()).toEqual([]);
        const market = yield* payee("supermarket");
        yield* call("update_payee", { id: market, learnCategories: false });
        for (let i = 0; i < 3; i += 1) {
          yield* enter("supermarket", food);
        }
        expect(yield* categoryRules()).toEqual([]);
      }),
    );

    it.effect("adding transactions without a payee never changes rules", () =>
      Effect.gen(function* addingTransactionsWithoutAPayeeNever() {
        const { enter, categoryRules, food, beer, rule, payee } = yield* learn();
        const foo = yield* payee("foo");
        const bar = yield* payee("bar");
        yield* rule({
          conditions: [{ op: "is", field: "payee", value: foo }],
          actions: [{ op: "set", field: "category", value: beer }],
        });
        yield* rule({
          conditions: [{ op: "oneOf", field: "payee", value: [foo, bar] }],
          actions: [{ op: "set", field: "category", value: beer }],
        });
        for (let i = 0; i < 3; i += 1) {
          yield* enter(null, food);
        }
        const rules = yield* categoryRules();
        expect(rules.map((r) => valueOf(r.actions[0]))).toEqual([beer, beer]);
      }),
    );
  });
});
