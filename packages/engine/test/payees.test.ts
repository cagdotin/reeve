import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { addDays, today } from "@reeve/contract/rules";
import { scratch, inBook, present, writeDoubledPayee } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let checking: string;

let food: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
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

const spend = (name: string | null, date: string, amount = -1000, category = food) =>
  call("create_transaction", {
    account: checking,
    date,
    amount,
    payee: name,
    category,
  });

const setter = (id: string, category = food) =>
  call("create_rule", {
    stage: "default",
    conditionsOp: "and",
    conditions: [{ op: "is", field: "payee", value: id }],
    actions: [{ op: "set", field: "category", value: category }],
  });

const activity = (since?: string) => call("payee_activity", since === undefined ? {} : { since });

const row = Effect.fnUntraced(function* row(name: string, since?: string) {
  return (yield* activity(since)).payees.find((each) => each.name === name);
});

describe("payee descriptions", () => {
  it.effect("are kept, cleaned and cleared", () =>
    Effect.gen(function* areKeptCleanedAndCleared() {
      const id = yield* payee("GOTAX");
      const set = yield* call("update_payee", { id, description: "  Taxi app  " });
      expect(set.description).toBe("Taxi app");
      expect((yield* call("update_payee", { id, description: "  " })).description).toBeNull();
      expect((yield* call("create_payee", { name: "gotax", description: "Cab" })).description).toBe(
        "Cab",
      );
    }),
  );

  it.effect("carry over a merge when the target has none", () =>
    Effect.gen(function* carryOverAMergeWhenThe() {
      const target = yield* payee("A");
      const other = (yield* call("create_payee", { name: "B", description: "From B" })).id;
      const merged = yield* call("merge_payees", { target, merge: [other] });
      expect(merged.description).toBe("From B");
    }),
  );
});

const payeeNames = () =>
  call("list_payees").pipe(Effect.map((all) => all.map((each) => each.name).toSorted()));

describe("one payee whatever the case, in every alphabet", () => {
  const spellings = [
    ["Bäckerei", "BÄCKEREI"],
    ["Ταβέρνα Νίκος", "ΤΑΒΈΡΝΑ ΝΊΚΟΣ"],
    ["Пекарня", "ПЕКАРНЯ"],
    ["Gasthof Straß", "GASTHOF STRASS"],
  ] as const;

  it.effect("is found by an entered transaction and an import", () =>
    Effect.gen(function* isFoundByAnEnteredTransaction() {
      for (const [index, [name, shouted]] of spellings.entries()) {
        yield* payee(name);
        yield* spend(shouted, "2026-10-01");
        yield* call("import_transactions", {
          account: checking,
          titleCasePayees: false,
          rows: [{ date: "2026-10-02", amount: -2000 - index, payee: shouted }],
        });
      }
      expect(yield* payeeNames()).toEqual(spellings.map(([name]) => name).toSorted());
    }),
  );

  it.effect("keeps names that differ in their accents apart", () =>
    Effect.gen(function* keepsNamesThatDifferInTheir() {
      yield* payee("Bäckerei");
      yield* spend("BACKEREI", "2026-10-01");
      expect(yield* payeeNames()).toEqual(["BACKEREI", "Bäckerei"]);
    }),
  );

  it.effect("gets the payee's category rule when a transaction arrives in another case", () =>
    Effect.gen(function* getsThePayeeSCategoryRule() {
      yield* setter(yield* payee("Bäckerei"), bills);
      const created = yield* call("create_transaction", {
        account: checking,
        date: "2026-10-01",
        amount: -1000,
        payee: "BÄCKEREI",
      });
      const { rows } = yield* call("list_transactions", { account: checking });
      expect(
        present(rows.find((each) => each.transactionId === created.id)).counterpart,
      ).toMatchObject({ name: "Bills" });
    }),
  );

  it.effect("leaves payees already doubled apart until they are merged", () =>
    Effect.gen(function* leavesPayeesAlreadyDoubledApartUntil() {
      const older = yield* payee("Bäckerei");
      writeDoubledPayee(s.path.join(s.home, "books", `${book}.sqlite`), "doubled", "BÄCKEREI");
      for (const name of ["Bäckerei", "BÄCKEREI", "bäckerei", "bÄckerei"]) {
        yield* spend(name, "2026-10-01");
      }
      const counts = (yield* call("list_payees")).map((each) => [each.id, each.transactionCount]);
      expect(Object.fromEntries(counts)).toEqual({ [older]: 3, doubled: 1 });
      const saved = yield* call("update_payee", {
        id: "doubled",
        name: "BÄCKEREI",
        description: "Bread",
      });
      expect(saved.description).toBe("Bread");
      const { groups } = yield* call("suggest_payee_merges", {});
      expect(groups.map((group) => group.map((each) => each.id).toSorted())).toEqual([
        [older, "doubled"].toSorted(),
      ]);
    }),
  );
});

describe("renaming a payee", () => {
  it.effect("refuses a name another payee has, in any case", () =>
    Effect.gen(function* refusesANameAnotherPayeeHas() {
      yield* payee("Billa");
      const id = yield* payee("Bila");
      expect((yield* Effect.flip(call("update_payee", { id, name: "BILLA" }))).message).toMatch(
        /already a payee/u,
      );
      expect((yield* call("list_payees")).map((each) => each.name)).toEqual(["Bila", "Billa"]);
    }),
  );

  it.effect("refuses another payee's name in another case outside ASCII", () =>
    Effect.gen(function* refusesAnotherPayeeSNameOutside() {
      yield* payee("Bäckerei");
      const id = yield* payee("Konditorei");
      expect((yield* Effect.flip(call("update_payee", { id, name: "BÄCKEREI" }))).message).toMatch(
        /already a payee named Bäckerei/u,
      );
    }),
  );

  it.effect("changes the case of its own name", () =>
    Effect.gen(function* changesTheCaseOfItsOwn() {
      const id = yield* payee("billa");
      expect((yield* call("update_payee", { id, name: "BILLA" })).name).toBe("BILLA");
    }),
  );
});

describe("deleting a payee", () => {
  it.effect("leaves no rule that matches transactions without a payee", () =>
    Effect.gen(function* leavesNoRuleThatMatchesTransactions() {
      const id = yield* payee("Lidl");
      yield* setter(id);
      yield* call("delete_payees", { ids: [id] });
      expect(yield* call("list_rules")).toEqual([]);
      const created = yield* call("create_transaction", {
        account: checking,
        date: "2026-10-10",
        amount: -1000,
      });
      const { rows } = yield* call("list_transactions", { account: checking });
      expect(
        present(rows.find((each) => each.transactionId === created.id)).counterpart,
      ).not.toMatchObject({
        name: "Food",
      });
    }),
  );

  it.effect("only takes it out of a list of payees", () =>
    Effect.gen(function* onlyTakesItOutOfA() {
      const one = yield* payee("One");
      const two = yield* payee("Two");
      yield* call("create_rule", {
        stage: "default",
        conditionsOp: "and",
        conditions: [{ op: "oneOf", field: "payee", value: [one, two] }],
        actions: [{ op: "set", field: "category", value: food }],
      });
      yield* call("delete_payees", { ids: [one] });
      const [rule] = yield* call("list_rules");
      expect(present(present(rule).conditions[0]).value).toEqual([two]);
      yield* call("delete_payees", { ids: [two] });
      expect(yield* call("list_rules")).toEqual([]);
    }),
  );

  it.effect("drops a rule's action that sets it, keeping the rule's others", () =>
    Effect.gen(function* dropsARuleSActionThat() {
      const id = yield* payee("Renamed");
      yield* call("create_rule", {
        stage: "default",
        conditionsOp: "and",
        conditions: [{ op: "contains", field: "notes", value: "x" }],
        actions: [
          { op: "set", field: "payee", value: id },
          { op: "set", field: "category", value: food },
        ],
      });
      yield* call("delete_payees", { ids: [id] });
      const [rule] = yield* call("list_rules");
      expect(present(rule).actions.map((each) => ("field" in each ? each.field : each.op))).toEqual(
        ["category"],
      );
    }),
  );

  it.effect("is refused while a schedule names it, changing nothing", () =>
    Effect.gen(function* isRefusedWhileAScheduleNames() {
      const id = yield* payee("Rent");
      yield* call("create_schedule", {
        name: "Rent",
        payee: "Rent",
        account: checking,
        amount: -1000,
        date: "2026-10-10",
      });
      yield* spend("Rent", "2026-10-01");
      expect((yield* Effect.flip(call("delete_payees", { ids: [id] }))).message).toMatch(
        /schedule Rent/u,
      );
      expect(present(yield* row("Rent")).transactionCount).toBe(1);
    }),
  );

  it.effect("comes back with its rule on undo", () =>
    Effect.gen(function* comesBackWithItsRuleOn() {
      const id = yield* payee("Lidl");
      yield* setter(id);
      yield* call("delete_payees", { ids: [id] });
      yield* call("undo");
      expect(yield* call("list_rules")).toHaveLength(1);
    }),
  );
});

describe("payee_activity", () => {
  it.effect("counts the range apart from all time, and lists only payees in range", () =>
    Effect.gen(function* countsTheRangeApartFromAll() {
      yield* spend("Old", "2026-01-05");
      yield* spend("Both", "2026-01-05");
      yield* spend("Both", "2026-09-05", -2500);
      yield* spend("Both", "2026-09-06", -500);
      const overview = yield* activity("2026-09-01");
      expect(overview.payees.map((each) => each.name)).toEqual(["Both"]);
      expect(overview.total).toBe(2);
      expect(overview.earliest).toBe("2026-01-05");
      expect(overview.payees[0]).toMatchObject({
        transactionCount: 3,
        rangeTransactions: 2,
        rangeSpent: 3000,
        lastTransaction: "2026-09-06",
      });
    }),
  );

  it.effect("lists unused payees only for all time", () =>
    Effect.gen(function* listsUnusedPayeesOnlyForAll() {
      yield* payee("Unused");
      expect((yield* activity("2026-01-01")).payees).toEqual([]);
      expect(present(yield* row("Unused")).lastTransaction).toBeNull();
    }),
  );

  it.effect("orders a payee's categories by use", () =>
    Effect.gen(function* ordersAPayeeSCategoriesBy() {
      yield* spend("Mixed", "2026-09-01", -100, bills);
      yield* spend("Mixed", "2026-09-02", -100, food);
      yield* spend("Mixed", "2026-09-03", -100, food);
      expect(present(yield* row("Mixed")).categories).toMatchObject([
        { name: "Food", transactions: 2 },
        { name: "Bills", transactions: 1 },
      ]);
    }),
  );

  it.effect("counts rules, and finds setters that repeat one category", () =>
    Effect.gen(function* countsRulesAndFindsSettersThat() {
      const id = yield* payee("Twice");
      const other = yield* payee("Different");
      yield* setter(id);
      yield* setter(id);
      yield* setter(other, food);
      yield* setter(other, bills);
      expect(yield* row("Twice")).toMatchObject({ ruleCount: 2, duplicateRules: true });
      expect(yield* row("Different")).toMatchObject({ ruleCount: 2, duplicateRules: false });
    }),
  );

  it.effect("counts what needs attention over the whole book, whatever the range", () =>
    Effect.gen(function* countsWhatNeedsAttentionOverThe() {
      yield* payee("Unused");
      const dup = yield* payee("Dup");
      yield* setter(dup);
      yield* setter(dup);
      for (const day of ["01", "02", "03"]) {
        yield* spend("Friend", `2026-01-${day}`);
      }
      yield* call("update_payee", {
        id: present((yield* call("list_payees")).find((each) => each.name === "Friend")).id,
        learnCategories: false,
      });
      const friend = yield* row("Friend");
      for (const rule of yield* call("list_rules")) {
        if (present(rule.conditions[0]).value === present(friend).id) {
          yield* call("delete_rules", { ids: [rule.id] });
        }
      }

      expect((yield* activity("2026-10-01")).attention).toEqual({
        unused: 2,
        repeatWithoutRule: 1,
        duplicateRules: 1,
        ruleDisagrees: 0,
      });
    }),
  );
});

const daysAgo = (days: number) => addDays(today(), -days);

describe("payee_activity's patterns", () => {
  it.effect("counts as many days before the range as the range has, both ends included", () =>
    Effect.gen(function* countsAsManyDaysBeforeThe() {
      yield* spend("First day before", daysAgo(11), -1000);
      yield* spend("Last day before", daysAgo(21), -1000);
      yield* spend("Too early", daysAgo(22), -1000);
      const overview = yield* activity(daysAgo(10));
      expect(present(overview.summary.previous).transactions).toBe(2);
    }),
  );

  it.effect("compares the range with as many days before it", () =>
    Effect.gen(function* comparesTheRangeWithAsMany() {
      yield* spend("Steady", daysAgo(50), -1000);
      yield* spend("Steady", daysAgo(5), -3000);
      yield* spend("Fresh", today(), -500);
      const overview = yield* activity(daysAgo(30));
      expect(overview.summary).toEqual({
        payees: 2,
        newPayees: 1,
        transactions: 2,
        spent: 3500,
        previous: { payees: 1, newPayees: 1, transactions: 1, spent: 1000 },
      });
      expect(overview.movers.map((each) => [each.name, each.spent, each.previousSpent])).toEqual([
        ["Steady", 3000, 1000],
        ["Fresh", 500, 0],
      ]);
      expect(present(overview.payees.find((each) => each.name === "Fresh")).newInRange).toBe(true);
      expect(present(overview.payees.find((each) => each.name === "Steady")).newInRange).toBe(
        false,
      );
    }),
  );

  it.effect("has no comparison over all time, and always twelve months", () =>
    Effect.gen(function* hasNoComparisonOverAllTime() {
      yield* spend("A", "2026-01-05");
      const overview = yield* activity();
      expect(overview.summary.previous).toBeNull();
      expect(overview.movers).toEqual([]);
      expect(overview.months).toHaveLength(12);
    }),
  );

  it.effect("lists a settled price, not a one-off or a different purchase", () =>
    Effect.gen(function* listsASettledPriceNotA() {
      for (const [i, amount] of [-1599, -1599, -1799, -1799].entries()) {
        yield* spend("Plan", `2026-0${i + 1}-06`, amount);
      }
      for (const [i, amount] of [-340, -3300, -3300].entries()) {
        yield* spend("Tickets", `2026-0${i + 1}-07`, amount);
      }
      for (const [i, amount] of [-7000, -7000, -13_000, -7000, -7000].entries()) {
        yield* spend("Phone", `2026-0${i + 1}-08`, amount);
      }
      expect((yield* activity()).priceChanges).toMatchObject([
        { name: "Plan", from: 1599, to: 1799, date: "2026-03-06" },
      ]);
    }),
  );

  it.effect("finds a regular payee gone quiet, not one used on a trip", () =>
    Effect.gen(function* findsARegularPayeeGoneQuiet() {
      for (const month of ["01", "02", "03", "04", "05", "06"]) {
        yield* spend("Regular", `2025-${month}-10`);
      }
      for (const day of ["01", "02", "03", "04"]) {
        yield* spend("Trip", `2025-06-${day}`);
      }
      const [quiet, ...others] = (yield* activity()).quiet;
      expect(others).toEqual([]);
      expect(quiet).toMatchObject({ name: "Regular", lastTransaction: "2025-06-10" });
      expect(present(quiet).usualGap).toBeGreaterThan(27);
    }),
  );

  it.effect("flags a rule that recent transactions ignore", () =>
    Effect.gen(function* flagsARuleThatRecentTransactions() {
      const id = yield* payee("Drugstore");
      yield* setter(id, bills);
      yield* call("update_payee", { id, learnCategories: false });
      for (const day of ["01", "02", "03"]) {
        const created = yield* spend("Drugstore", `2026-09-${day}`);
        yield* call("update_transaction", { id: created.id, account: checking, category: food });
      }
      expect(present(yield* row("Drugstore")).ruleDisagrees).toBe(true);
      expect((yield* activity()).attention.ruleDisagrees).toBe(1);
      const other = yield* payee("Agrees");
      yield* setter(other, food);
      for (const day of ["01", "02", "03"]) {
        yield* spend("Agrees", `2026-09-${day}`);
      }
      expect(present(yield* row("Agrees")).ruleDisagrees).toBe(false);
    }),
  );
});

describe("payees that look like one", () => {
  const names = Effect.fnUntraced(function* names(
    scope: Partial<BookInput<"suggest_payee_merges">> = {},
  ) {
    return (yield* call("suggest_payee_merges", scope)).groups.map((group) =>
      group.map((each) => each.name),
    );
  });

  it.effect("groups payees whose words begin with another's, the most used first", () =>
    Effect.gen(function* groupsPayeesWhoseWordsBeginWith() {
      for (const name of [
        "Spar",
        "Spar Dankt",
        "Spar 4824",
        "Interspar",
        "Billa",
        "SP Northwind",
      ]) {
        yield* payee(name);
      }
      yield* spend("Spar Dankt", today());
      yield* spend("Spar Dankt", today());
      expect(yield* names()).toEqual([["Spar Dankt", "Spar", "Spar 4824"]]);
    }),
  );

  it.effect("lets a short word lead no group", () =>
    Effect.gen(function* letsAShortWordLeadNo() {
      yield* payee("BH");
      yield* payee("SP Northwind");
      expect(yield* names()).toEqual([]);
    }),
  );

  it.effect("never suggests payees kept apart, and undo brings them back", () =>
    Effect.gen(function* neverSuggestsPayeesKeptApartAnd() {
      const trafik = yield* payee("Trafik");
      const adam = yield* payee("Trafik Otto");
      yield* payee("Trafik 3213");
      expect(yield* call("keep_payees_apart", { payees: [trafik, adam] })).toEqual({ pairs: 1 });
      expect(yield* names()).toEqual([["Trafik", "Trafik 3213"]]);
      yield* call("undo");
      expect(yield* names()).toEqual([["Trafik", "Trafik 3213", "Trafik Otto"]]);
    }),
  );

  it.effect("forgets what was kept apart when a payee goes", () =>
    Effect.gen(function* forgetsWhatWasKeptApartWhen() {
      const [a, b] = [yield* payee("Hofer"), yield* payee("Hofer Wien")];
      yield* call("keep_payees_apart", { payees: [a, b] });
      yield* call("merge_payees", { target: a, merge: [b] });
      expect(yield* names()).toEqual([]);
      expect((yield* call("list_payees")).map((each) => each.name)).toEqual(["Hofer"]);
    }),
  );

  it.effect("scoped to an account, keeps the groups with a payee on it, whole", () =>
    Effect.gen(function* scopedToAnAccountKeepsThe() {
      const savings = (yield* call("create_account", { name: "Savings" })).id;
      for (const name of ["Billa", "Hofer", "Hofer Wien"]) {
        yield* payee(name);
      }
      yield* spend("Billa 1234", today());
      yield* call("create_transaction", {
        account: savings,
        date: today(),
        amount: -500,
        payee: "Hofer 77",
        category: food,
      });
      expect(yield* names({ account: checking })).toEqual([["Billa 1234", "Billa"]]);
      expect(yield* names({ account: savings })).toEqual([["Hofer 77", "Hofer", "Hofer Wien"]]);
      expect(yield* names({ onBudget: true })).toHaveLength(2);
      expect((yield* Effect.flip(names({ account: "nope" }))).message).toMatch(/not found|nope/iu);
    }),
  );

  it.effect("refuses to keep fewer than two payees apart", () =>
    Effect.gen(function* refusesToKeepFewerThanTwo() {
      const only = yield* payee("Solo");
      expect(
        (yield* Effect.flip(call("keep_payees_apart", { payees: [only, only] }))).message,
      ).toMatch(/two or more/u);
    }),
  );
});
