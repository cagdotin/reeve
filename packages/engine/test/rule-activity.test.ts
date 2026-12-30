import { Effect } from "effect";
import { addDays, addMonths, monthOf, today } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, writeOlderRule, inBook, present } from "./helpers.ts";
import type { BookInput, RuleAction, RuleCondition, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let checking: string;

let savings: string;

let food: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    savings = (yield* s.call("create_account", { book, name: "Savings" })).id;
    const groups = yield* s.call("list_categories", { book });

    const named = (name: string) =>
      present(present(groups[0]).categories.find((c) => c.name === name)).id;

    food = named("Food");
    bills = named("Bills");
  }),
);

const call = inBook(
  () => s,
  () => book,
);

const payee = Effect.fnUntraced(function* payee(name: string) {
  return (yield* call("create_payee", { name })).id;
});

const spend = (
  name: string | null,
  date: string,
  category: string | null = food,
  amount = -1000,
) => {
  const spent = { account: checking, date, amount, payee: name };

  return call("create_transaction", category === null ? spent : { ...spent, category });
};

const rule = (
  conditions: readonly RuleCondition[],
  actions: readonly RuleAction[] = [{ op: "set", field: "notes", value: "seen" }],
  more: Partial<BookInput<"create_rule">> = {},
) => call("create_rule", { conditions, actions, recategorize: false, ...more });

const setter = (id: string, category = food, more: Partial<BookInput<"create_rule">> = {}) =>
  rule(
    [{ field: "payee", op: "is", value: id }],
    [{ op: "set", field: "category", value: category }],
    more,
  );

const activity = (since?: string) => call("rule_activity", since === undefined ? {} : { since });

const row = Effect.fnUntraced(function* row(id: string, since?: string) {
  return (yield* activity(since)).rules.find((each) => each.id === id);
});

const thisMonth = monthOf(today());

const dayIn = (monthsAgo: number, date = "15") => `${addMonths(thisMonth, -monthsAgo)}-${date}`;

describe("rule_activity matches", () => {
  it.effect("counts what conditions match in the range, by month, with the last match", () =>
    Effect.gen(function* countsWhatConditionsMatchInThe() {
      const id = yield* payee("Grocer");
      const { id: ruleId } = yield* setter(id);
      yield* spend("Grocer", dayIn(1));
      yield* spend("Grocer", dayIn(1, "16"));
      yield* spend("Grocer", dayIn(5));
      yield* spend("Other", dayIn(1));

      const all = yield* row(ruleId);
      expect(present(all).matches).toBe(3);
      expect(present(all).totalMatches).toBe(3);
      expect(present(all).lastMatch).toBe(dayIn(1, "16"));
      expect(present(all).months).toHaveLength(12);
      expect(present(all).months[10]).toBe(2);
      expect(present(all).months[6]).toBe(1);

      const recent = yield* row(ruleId, dayIn(2));
      expect(present(recent).matches).toBe(2);
      expect(present(recent).totalMatches).toBe(3);
    }),
  );

  it.effect("previews every row it counts, even when a transfer has another side", () =>
    Effect.gen(function* previewsEveryRowItCountsEven() {
      const { id } = yield* rule([{ field: "account", op: "is", value: savings }]);
      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -500,
        transferAccount: savings,
      });
      const preview = yield* call("preview_rule", { rule: id, limit: 1 });
      expect(preview.rows).toHaveLength(1);
      expect(present(preview.rows[0]).accountId).toBe(savings);
    }),
  );

  it.effect("counts a transfer once when a rule matches both of its sides", () =>
    Effect.gen(function* countsATransferOnceWhenA() {
      const { id } = yield* rule([{ field: "transfer", op: "is", value: true }]);
      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -500,
        transferAccount: savings,
      });
      expect(present(yield* row(id)).totalMatches).toBe(1);
    }),
  );

  it.effect("counts a split once, and matches conditions together on one line", () =>
    Effect.gen(function* countsASplitOnceAndMatches() {
      const both = yield* rule([
        { field: "category", op: "is", value: food },
        { field: "amount", op: "is", value: -300 },
      ]);

      const never = yield* rule([
        { field: "category", op: "is", value: bills },
        { field: "amount", op: "is", value: -300 },
      ]);

      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -1000,
        payee: "Shop",
        splits: [
          { category: food, amount: -300 },
          { category: bills, amount: -700 },
        ],
      });
      expect(present(yield* row(both.id)).totalMatches).toBe(1);
      expect(present(yield* row(never.id)).totalMatches).toBe(0);
    }),
  );

  it.effect("agrees with preview_rule for every kind of condition", () =>
    Effect.gen(function* agreesWithPreviewRuleForEvery() {
      const grocer = yield* payee("Grocer");
      const landlord = yield* payee("Landlord");
      yield* spend("Grocer", dayIn(1));
      yield* spend("GROCER two", dayIn(2));
      yield* spend("Landlord", dayIn(3), bills, -90_000);
      yield* spend(null, dayIn(4), null);
      yield* call("create_transaction", {
        account: savings,
        date: dayIn(1),
        amount: 2000,
        payee: "Landlord",
        notes: "refund #tax",
        category: bills,
      });
      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -500,
        transferAccount: savings,
      });

      const conditionSets: readonly { conditions: RuleCondition[]; conditionsOp?: "and" | "or" }[] =
        [
          { conditions: [{ field: "payee", op: "is", value: grocer }] },
          { conditions: [{ field: "payee", op: "is", value: null }] },
          { conditions: [{ field: "payee", op: "isNot", value: grocer }] },
          { conditions: [{ field: "payee", op: "oneOf", value: [grocer, landlord] }] },
          { conditions: [{ field: "payee", op: "notOneOf", value: [grocer] }] },
          { conditions: [{ field: "payee", op: "contains", value: "grocer" }] },
          { conditions: [{ field: "payee", op: "matches", value: "^land" }] },
          { conditions: [{ field: "account", op: "is", value: savings }] },
          { conditions: [{ field: "account", op: "offBudget", value: null }] },
          { conditions: [{ field: "category", op: "is", value: food }] },
          { conditions: [{ field: "category", op: "is", value: null }] },
          { conditions: [{ field: "category", op: "isNot", value: null }] },
          { conditions: [{ field: "amount", op: "lt", value: -5000 }] },
          { conditions: [{ field: "amount_inflow", op: "gt", value: 1000 }] },
          { conditions: [{ field: "notes", op: "hasTags", value: "#tax" }] },
          { conditions: [{ field: "date", op: "is", value: addMonths(thisMonth, -1) }] },
          {
            conditions: [
              { field: "payee", op: "is", value: landlord },
              { field: "account", op: "is", value: savings },
            ],
          },
          {
            conditionsOp: "or",
            conditions: [
              { field: "payee", op: "is", value: grocer },
              { field: "payee", op: "is", value: landlord },
            ],
          },
          {
            conditionsOp: "or",
            conditions: [
              { field: "payee", op: "is", value: grocer },
              { field: "amount", op: "gt", value: 0 },
            ],
          },
          { conditions: [] },
        ];

      for (const given of conditionSets) {
        const { id } = yield* rule(given.conditions, undefined, {
          conditionsOp: given.conditionsOp ?? "and",
        });

        const preview = yield* call("preview_rule", { rule: id });
        const expected = new Set(preview.rows.map((each) => each.transactionId));
        expect(
          { given, count: present(yield* row(id)).totalMatches },
          "The index is only an optimization: every kind of condition must count what preview_rule does.",
        ).toEqual({
          given,
          count: expected.size,
        });
      }
    }),
  );
});

const daysAgo = (days: number) => addDays(today(), -days);

describe("rule_activity totals", () => {
  it.effect("covers transactions that can carry a category, and counts as the register does", () =>
    Effect.gen(function* coversTransactionsThatCanCarryA() {
      const id = yield* payee("Grocer");
      yield* setter(id);
      yield* spend("Grocer", dayIn(1));
      yield* spend("Other", dayIn(1));
      yield* spend("Unknown", dayIn(1), null);
      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -500,
        transferAccount: savings,
      });
      const { summary } = yield* activity();
      expect(summary.transactions).toBe(3);
      expect(summary.covered).toBe(1);
      expect(summary.uncategorized).toBe(1);
      expect(summary.active).toBe(1);
      expect(summary.previous).toBeNull();
      const register = yield* call("list_transactions", { uncategorized: true });
      expect(register.total).toBe(1);
    }),
  );

  it.effect("counts as many days before the range as the range has, both ends included", () =>
    Effect.gen(function* countsAsManyDaysBeforeThe() {
      const id = yield* payee("Grocer");
      yield* setter(id);

      yield* spend("Grocer", daysAgo(11));
      yield* spend("Grocer", daysAgo(21));
      yield* spend("Grocer", daysAgo(22));
      const { summary } = yield* activity(daysAgo(10));
      expect(present(summary.previous).transactions).toBe(2);
    }),
  );

  it.effect("compares a range with as many days before it", () =>
    Effect.gen(function* comparesARangeWithAsMany() {
      const id = yield* payee("Grocer");
      yield* setter(id);
      yield* spend("Grocer", dayIn(0, "01"));
      yield* spend("Grocer", dayIn(3));
      const days = 60;
      const since = addDays(today(), -days);
      const { summary } = yield* activity(since);
      expect(present(summary.previous).transactions + summary.transactions).toBeGreaterThan(0);
      expect(present(summary.previous).active + summary.active).toBeGreaterThan(0);
    }),
  );
});

describe("rule_activity problems", () => {
  it.effect("finds rules with the same conditions that set different categories", () =>
    Effect.gen(function* findsRulesWithTheSameConditions() {
      const id = yield* payee("Noodle");
      const one = yield* setter(id, food);
      const two = yield* setter(id, bills);
      const other = yield* setter(yield* payee("Else"), bills);
      expect(present(yield* row(one.id)).problems.conflict).toBe(true);
      expect(present(yield* row(two.id)).problems.conflict).toBe(true);
      expect(present(yield* row(other.id)).problems.conflict).toBe(false);
    }),
  );

  it.effect("calls rules duplicates when stage, conditions and actions all agree", () =>
    Effect.gen(function* callsRulesDuplicatesWhenStageConditions() {
      const id = yield* payee("Netflix");
      const one = yield* setter(id);
      const two = yield* setter(id);
      const later = yield* setter(id, food, { stage: "post" });
      expect(present(yield* row(one.id)).problems.duplicate).toBe(true);
      expect(present(yield* row(two.id)).problems.duplicate).toBe(true);
      expect(present(yield* row(later.id)).problems.duplicate).toBe(false);
      expect(present(yield* row(one.id)).problems.conflict).toBe(false);
    }),
  );

  it.effect("sees duplicates whatever the order and case of their conditions", () =>
    Effect.gen(function* seesDuplicatesWhateverTheOrderAnd() {
      const a = yield* rule([
        { field: "imported_payee", op: "contains", value: "SHOP" },
        { field: "amount", op: "lt", value: 0 },
      ]);

      const b = yield* rule([
        { field: "amount", op: "lt", value: 0 },
        { field: "imported_payee", op: "contains", value: "shop" },
      ]);

      expect(present(yield* row(a.id)).problems.duplicate).toBe(true);
      expect(present(yield* row(b.id)).problems.duplicate).toBe(true);
    }),
  );

  it.effect("calls a learned rule and the same rule by hand duplicates", () =>
    Effect.gen(function* callsALearnedRuleAndThe() {
      const id = yield* payee("Cafe");

      for (const date of ["10", "11", "12"]) {
        yield* spend("Cafe", dayIn(1, date));
      }

      const byHand = yield* rule(
        [{ value: id, field: "payee", op: "is" }],
        [{ value: food, field: "category", op: "set" }],
      );

      expect(present(yield* row(byHand.id)).problems.duplicate).toBe(true);
      const { rules } = yield* activity();
      expect(rules.filter((each) => each.problems.duplicate)).toHaveLength(2);
    }),
  );

  it.effect("does not call a plain rule and a schedule's rule for one payee duplicates", () =>
    Effect.gen(function* doesNotCallAPlainRule() {
      const id = yield* payee("Landlord");
      const plain = yield* setter(id);
      yield* call("create_schedule", {
        payee: "Landlord",
        account: checking,
        amount: -90_000,
        amountOp: "is",
        date: dayIn(-1),
        category: food,
      });
      expect(present(yield* row(plain.id)).problems.duplicate).toBe(false);
    }),
  );

  it.effect("calls a rule quiet after twelve months without a match", () =>
    Effect.gen(function* callsARuleQuietAfterTwelve() {
      yield* spend("Other", dayIn(1));
      const id = yield* payee("Old");
      const stale = yield* setter(id);
      yield* spend("Old", dayIn(14));
      const current = yield* setter(yield* payee("New"));
      yield* spend("New", dayIn(1));
      expect(present(yield* row(stale.id)).problems.quiet).toBe(true);
      expect(present(yield* row(current.id)).problems.quiet).toBe(false);
    }),
  );

  it.effect("does not call a rule quiet when it clears away what it matched", () =>
    Effect.gen(function* doesNotCallARuleQuiet() {
      yield* spend("Other", dayIn(1));

      const renames = yield* rule(
        [{ field: "payee", op: "is", value: yield* payee("Old name") }],
        [{ op: "set", field: "payee", value: yield* payee("New name") }],
      );

      const fills = yield* rule(
        [{ field: "category", op: "is", value: null }],
        [{ op: "set", field: "category", value: food }],
      );

      const deletes = yield* rule(
        [{ field: "payee", op: "is", value: yield* payee("Spam") }],
        [{ op: "delete-transaction" }],
      );

      for (const { id } of [renames, fills, deletes]) {
        expect(present(yield* row(id)).problems.quiet).toBe(false);
      }
    }),
  );

  it.effect("calls nothing quiet in a book with no transactions", () =>
    Effect.gen(function* callsNothingQuietInABook() {
      const { id } = yield* setter(yield* payee("Grocer"));
      expect(present(yield* row(id)).problems.quiet).toBe(false);
    }),
  );

  it.effect("does not call a schedule's rule quiet, and says which schedule owns it", () =>
    Effect.gen(function* doesNotCallAScheduleS() {
      yield* spend("Other", dayIn(1));

      const schedule = yield* call("create_schedule", {
        name: "Rent",
        payee: "Landlord",
        account: checking,
        amount: -90_000,
        amountOp: "is",
        date: dayIn(-1),
      });

      const { rules } = yield* activity();
      const owned = rules.find((each) => each.schedule?.id === schedule.id);
      expect(present(present(owned).schedule).name).toBe("Rent");
      expect(present(present(owned).schedule).completed).toBe(false);
      expect(present(owned).problems.quiet).toBe(false);
    }),
  );

  it.effect("names hidden categories, hidden groups, closed accounts and what is gone", () =>
    Effect.gen(function* namesHiddenCategoriesHiddenGroupsClosed() {
      const groups = yield* call("list_categories", {});

      const hidden = yield* call("create_category", {
        name: "Hidden",
        groupId: present(groups[0]).id,
      });

      yield* call("update_category", { id: hidden.id, hidden: true });
      const closed = (yield* call("create_account", { name: "Old" })).id;
      yield* call("create_transaction", { account: closed, date: dayIn(9), amount: -100 });
      yield* call("create_transaction", { account: closed, date: dayIn(9), amount: 100 });
      yield* call("close_account", { id: closed });

      const sets = yield* rule(
        [{ field: "payee", op: "is", value: yield* payee("A") }],
        [{ op: "set", field: "category", value: hidden.id }],
      );

      const reads = yield* rule([{ field: "account", op: "oneOf", value: [closed, checking] }]);
      const gone = yield* rule([{ field: "payee", op: "is", value: yield* payee("B") }]);
      writeOlderRule((yield* s.call("get_book", { book })).file, gone.id, [
        { op: "set", field: "category", value: "no-such-category" },
      ]);
      const fine = yield* setter(yield* payee("C"));
      expect(present(yield* row(sets.id)).problems.stale).toEqual([
        { state: "hidden", field: "category", name: "Hidden" },
      ]);
      expect(present(yield* row(reads.id)).problems.stale).toEqual([
        { state: "closed", field: "account", name: "Old" },
      ]);
      expect(present(yield* row(gone.id)).problems.stale).toEqual([
        { state: "deleted", field: "category", name: null },
      ]);
      expect(present(yield* row(fine.id)).problems.stale).toEqual([]);
    }),
  );

  it.effect("does not read a text condition on an id field as an id", () =>
    Effect.gen(function* doesNotReadATextCondition() {
      const { id } = yield* rule([{ field: "payee", op: "contains", value: "shop" }]);
      expect(present(yield* row(id)).problems.stale).toEqual([]);
    }),
  );

  it.effect("sees when most of a rule's latest matches carry another category", () =>
    Effect.gen(function* seesWhenMostOfARule() {
      const id = yield* payee("Cafe");
      yield* call("update_payee", { id, learnCategories: false });

      for (const date of ["10", "11", "12", "13", "14"]) {
        yield* spend("Cafe", dayIn(1, date), food);
      }

      const wrong = yield* setter(id, bills);
      const seen = yield* row(wrong.id);
      expect(present(seen).problems.disagrees).toBe(true);
      expect(present(seen).categorized).toBe(5);
      expect(present(seen).carryingCategory).toBe(0);
    }),
  );
});

describe("rule_activity suggestions", () => {
  it.effect("lists payees with repeat transactions that no category rule matches", () =>
    Effect.gen(function* listsPayeesWithRepeatTransactionsThat() {
      const covered = yield* payee("Grocer");
      yield* call("update_payee", { id: yield* payee("Cafe"), learnCategories: false });

      for (const date of ["10", "11", "12"]) {
        yield* spend("Cafe", dayIn(1, date), food);
      }

      for (const date of ["10", "11", "12"]) {
        yield* spend("Grocer", dayIn(1, date), food);
      }

      yield* setter(covered);
      const { suggestions, suggestionCount } = yield* activity();
      expect(suggestions.map((each) => each.name)).toEqual(["Cafe"]);
      expect(suggestionCount).toBe(1);
      expect(suggestions[0]).toMatchObject({
        unmatched: 3,
        uncategorized: 0,
        category: food,
        categoryName: "Food",
      });
    }),
  );

  it.effect("still suggests a payee whose only rule sets something else", () =>
    Effect.gen(function* stillSuggestsAPayeeWhoseOnly() {
      const id = yield* payee("Cafe");
      yield* rule([{ field: "payee", op: "is", value: id }]);

      for (const date of ["10", "11", "12"]) {
        yield* spend("Cafe", dayIn(1, date), null);
      }

      const { suggestions } = yield* activity();
      expect(suggestions.map((each) => each.name)).toEqual(["Cafe"]);
    }),
  );

  it.effect("puts uncategorized payees first, and offers no category without a majority", () =>
    Effect.gen(function* putsUncategorizedPayeesFirstAndOffers() {
      yield* spend("Shop", dayIn(1), null);
      yield* spend("Shop", dayIn(1, "16"), null);
      yield* spend("Mixed", dayIn(1, "10"), food);
      yield* spend("Mixed", dayIn(1, "11"), bills);
      yield* spend("Mixed", dayIn(1, "12"), null);
      yield* spend("Mixed", dayIn(1, "13"), null);
      const { suggestions, uncategorizedPayees } = yield* activity();
      expect(suggestions.map((each) => each.name)).toEqual(["Mixed", "Shop"]);
      expect(present(suggestions[0]).category).toBeNull();
      expect(uncategorizedPayees).toBe(2);
    }),
  );

  it.effect("leaves out payees not used in twelve months", () =>
    Effect.gen(function* leavesOutPayeesNotUsedIn() {
      for (const date of ["10", "11", "12"]) {
        yield* spend("Gone", dayIn(14, date), null);
      }

      expect((yield* activity()).suggestions).toEqual([]);
    }),
  );
});

describe("a preview's count of transactions", () => {
  it.effect("is what apply_rules deletes, and what rule_activity counts", () =>
    Effect.gen(function* isWhatApplyRulesDeletesAnd() {
      yield* spend("Plain", dayIn(1));
      yield* call("create_transaction", {
        account: checking,
        date: dayIn(1),
        amount: -500,
        transferAccount: savings,
      });

      const { id } = yield* rule(
        [{ field: "account", op: "oneOf", value: [checking, savings] }],
        [{ op: "delete-transaction" }],
      );

      const preview = yield* call("preview_rule", { rule: id });
      expect(preview.total).toBe(3);
      expect(preview.transactions).toBe(2);
      expect(present(yield* row(id)).totalMatches).toBe(2);
      expect((yield* call("apply_rules", { rule: id })).deleted).toHaveLength(2);
    }),
  );
});

describe("duplicates compare actions exactly", () => {
  const conditions: RuleCondition[] = [{ field: "imported_payee", op: "contains", value: "acme" }];

  it.effect("does not call values that differ in case duplicates", () =>
    Effect.gen(function* doesNotCallValuesThatDiffer() {
      const upper = yield* rule(conditions, [
        { op: "set", field: "payee_name", value: "ACME Corp" },
      ]);

      const lower = yield* rule(conditions, [
        { op: "set", field: "payee_name", value: "acme corp" },
      ]);

      expect(present(yield* row(upper.id)).problems.duplicate).toBe(false);
      expect(present(yield* row(lower.id)).problems.duplicate).toBe(false);
    }),
  );

  it.effect("does not call the same actions in another order duplicates", () =>
    Effect.gen(function* doesNotCallTheSameActions() {
      const first = { op: "set", field: "notes", value: "first" } as const;
      const second = { op: "set", field: "notes", value: "second" } as const;
      const one = yield* rule(conditions, [first, second]);
      const two = yield* rule(conditions, [second, first]);
      expect(present(yield* row(one.id)).problems.duplicate).toBe(false);
      expect(present(yield* row(two.id)).problems.duplicate).toBe(false);
    }),
  );
});

describe("update_rule on a schedule's rule", () => {
  const schedule = Effect.fnUntraced(function* schedule() {
    const made = yield* call("create_schedule", {
      name: "Rent",
      payee: "Landlord",
      account: checking,
      amount: -90_000,
      amountOp: "is",
      date: dayIn(-1),
      frequency: "monthly",
    });

    return { made, own: yield* call("get_rule", { id: made.ruleId }) };
  });

  it.effect.each(["payee", "account", "amount", "date"])("refuses to drop its %s", (field) =>
    Effect.gen(function* refusesToDropIts() {
      const { own } = yield* schedule();

      const failure = yield* s.fails("update_rule", {
        book,
        id: own.id,
        conditions: own.conditions.filter((each) => each.field !== field),
      });

      expect(failure._tag).toBe("InvalidRequest");
      expect(failure.message).toContain('schedule "Rent"');
      expect(yield* call("get_rule", { id: own.id })).toEqual(own);
    }),
  );

  it.effect("refuses to change its date, or a stated condition's operator", () =>
    Effect.gen(function* refusesToChangeItsDateOr() {
      const { own } = yield* schedule();

      const moved = own.conditions.map((each) =>
        each.field === "date" ? { ...each, op: "is", value: dayIn(-5) } : each,
      );

      const failure = yield* s.fails("update_rule", { book, id: own.id, conditions: moved });
      expect(failure._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("refuses to drop its link or to match on any condition", () =>
    Effect.gen(function* refusesToDropItsLinkOr() {
      const { own } = yield* schedule();

      const unlinked = yield* s.fails("update_rule", {
        book,
        id: own.id,
        actions: own.actions.filter((each) => each.op !== "link-schedule"),
      });

      expect(unlinked._tag).toBe("InvalidRequest");
      const either = yield* s.fails("update_rule", { book, id: own.id, conditionsOp: "or" });
      expect(either._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("lets its other conditions, actions and stage change", () =>
    Effect.gen(function* letsItsOtherConditionsActionsAnd() {
      const { own } = yield* schedule();

      const updated = yield* call("update_rule", {
        id: own.id,
        stage: "post",
        conditions: [...own.conditions, { field: "notes", op: "contains", value: "rent" }],
        actions: [...own.actions, { op: "append-notes", value: "paid" }],
      });

      expect(updated.stage).toBe("post");
      expect(updated.conditions).toHaveLength(own.conditions.length + 1);
    }),
  );

  it.effect("leaves the schedule's own updates and other rules free", () =>
    Effect.gen(function* leavesTheScheduleSOwnUpdates() {
      const { made } = yield* schedule();

      const moved = yield* call("update_schedule", {
        id: made.id,
        payee: "New landlord",
        amount: -80_000,
        amountOp: "is",
      });

      expect(moved.payee).toBe("New landlord");
      const plain = yield* rule([{ field: "notes", op: "contains", value: "x" }]);
      const changed = yield* call("update_rule", { id: plain.id, conditions: [] });
      expect(changed.conditions).toEqual([]);
    }),
  );
});
