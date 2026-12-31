import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { present, scratch } from "../helpers.ts";
import type { Overrides, Scratch } from "../helpers.ts";

let s: Scratch;

let account: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    account = (yield* s.call("create_account", { name: "Checking" })).id;
  }),
);

const csv = (...days: readonly string[]) =>
  ["Date,Payee,Notes,Amount", ...days.map((day) => `${day},Aldi,,25.00`)].join("\n");

it.effect("adds nothing the second time when a row's nearest match is another row's own", () =>
  Effect.gen(function* addsNothingTheSecondTimeWhen() {
    yield* s.call("create_transaction", {
      date: "2026-06-09",
      account,
      amount: 2500,
      payee: "Rewe",
    });
    const input = { account, fileName: "bank.csv", content: csv("2026-06-01", "2026-06-02") };
    const first = yield* s.call("import_transactions", input);
    expect(first.added).toHaveLength(1);
    expect(first.updated).toHaveLength(1);
    const second = yield* s.call("import_transactions", input);
    expect(second.added).toEqual([]);
    const { rows } = yield* s.call("list_transactions", { account });
    expect(rows).toHaveLength(2);
  }),
);

it.effect("keeps two rows alike but for their notes on their own transactions", () =>
  Effect.gen(function* keepsTwoRowsAlikeButFor() {
    yield* s.call("create_transaction", { date: "2026-06-06", account, amount: 2500 });
    const input = {
      account,
      fileName: "bank.csv",
      content: [
        "Date,Payee,Notes,Amount",
        "2026-06-09,Aldi,card 12,25.00",
        "2026-06-02,Aldi,,25.00",
        "2026-06-09,Aldi,,25.00",
      ].join("\n"),
    };
    yield* s.call("import_transactions", input);
    const second = yield* s.call("import_transactions", input);
    expect(second.added).toEqual([]);
    expect(second.updated).toEqual([]);
  }),
);

it.effect("still takes a transaction of the same payee a few days off", () =>
  Effect.gen(function* stillTakesATransactionOfThe() {
    yield* s.call("create_transaction", {
      date: "2026-06-05",
      account,
      amount: 2500,
      payee: "Aldi",
    });

    const { added, updated } = yield* s.call("import_transactions", {
      account,
      fileName: "bank.csv",
      content: csv("2026-06-02"),
    });
    expect(added).toEqual([]);
    expect(updated).toHaveLength(1);
  }),
);

const statement = (...lines: readonly string[]) => ({
  fileName: "bank.csv",
  content: ["Date,Payee,Notes,Amount", ...lines.map((line) => `${line},25.00`)].join("\n"),
});

type Entered = Omit<Overrides<"create_transaction", "account">, "amount">;

const importedTwice = Effect.fnUntraced(function* importedTwice(
  entered: readonly Entered[],
  lines: readonly string[],
) {
  for (const each of entered) {
    yield* s.call("create_transaction", { ...each, account, amount: 2500 });
  }
  const input = { account, ...statement(...lines) };
  const first = yield* s.call("import_transactions", input);
  const second = yield* s.call("import_transactions", input);
  expect({ added: second.added, updated: second.updated }).toEqual({ added: [], updated: [] });
  return first.rows.map((row) => row.status);
});

it.effect.each([
  {
    name: "an unnamed transaction on a row's day, seed 830098609",
    entered: [{ date: "2026-06-04" }, { date: "2026-06-03", payee: "Aldi" }],
    lines: ["2026-06-04,Aldi,", "2026-06-01,Aldi,card 12"],
    statuses: ["update", "update"],
  },
  {
    name: "an unnamed transaction nearer than a named one, seed 950989491",
    entered: [{ date: "2026-06-09", payee: "Rent" }, { date: "2026-06-02" }],
    lines: ["2026-06-02,Rent,", "2026-06-01,Rent,"],
    statuses: ["update", "update"],
  },
])("settles after one import beside $name", ({ entered, lines, statuses }) =>
  Effect.gen(function* settlesAfterOneImportBeside() {
    expect(yield* importedTwice(entered, lines)).toEqual(statuses);
  }),
);

it.effect("settles after one import when a rule renames the rows, seed 915066193", () =>
  Effect.gen(function* settlesAfterOneImportWhenA() {
    const shop = yield* s.call("create_payee", { name: "Shop" });
    yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "imported_payee", value: "e" }],
      actions: [{ op: "set", field: "payee", value: shop.id }],
      recategorize: false,
    });
    const statuses = yield* importedTwice(
      [{ date: "2026-06-09", payee: "Rewe" }, { date: "2026-06-04" }],
      ["2026-06-07,Rewe,", "2026-06-01,Rewe,"],
    );
    expect(statuses).toEqual(["update", "update"]);
  }),
);

it.effect("adds this week's purchase instead of shifting last week's matches along", () =>
  Effect.gen(function* addsThisWeekSPurchaseInstead() {
    yield* s.call("import_transactions", {
      account,
      ...statement("2026-06-01,Aldi,", "2026-06-08,Aldi,"),
    });
    const next = yield* s.call("import_transactions", {
      account,
      ...statement("2026-06-08,Aldi,", "2026-06-15,Aldi,"),
    });
    expect(
      next.rows.map((row) => row.status),
      "the latest row comes first",
    ).toEqual(["new", "duplicate"]);
  }),
);

const cafe = (day: string) => `2026-04-${day},Cafe,card ${day}`;

const plain = (day: string) => `2026-04-${day},Cafe,`;

const daysAfter = Effect.fnUntraced(function* daysAfter(
  entered: readonly Entered[],
  files: readonly (readonly string[])[],
) {
  for (const each of entered) {
    yield* s.call("create_transaction", { ...each, account, amount: 2500 });
  }
  for (const lines of files) {
    yield* s.call("import_transactions", { account, ...statement(...lines) });
  }
  const { rows } = yield* s.call("list_transactions", { account });
  return rows.map((row) => `${row.date.slice(8)} ${row.payee ?? ""}`).toSorted();
});

it.effect.each([
  {
    name: "a day off the entry its neighbour matched",
    entered: "2026-04-15",
    files: [
      [cafe("14"), cafe("08")],
      [cafe("16"), cafe("14")],
    ],
    days: ["08 Cafe", "15 Cafe", "16 Cafe"],
  },
  {
    name: "a week after the entry its neighbour matched",
    entered: "2026-04-19",
    files: [
      [cafe("09"), cafe("16")],
      [cafe("16"), cafe("22")],
    ],
    days: ["09 Cafe", "19 Cafe", "22 Cafe"],
  },
  {
    name: "whose file no longer holds its neighbour, without notes",
    entered: "2026-04-15",
    files: [[plain("14")], [plain("16")], [plain("16"), plain("14")]],
    days: ["15 Cafe", "16 Cafe"],
  },
])("keeps a purchase $name", ({ days, entered, files }) =>
  Effect.gen(function* keepsAPurchase() {
    expect(yield* daysAfter([{ date: entered, payee: "Cafe" }], files)).toEqual(days);
  }),
);

it.effect("takes no transaction of another payee to pair more rows", () =>
  Effect.gen(function* takesNoTransactionOfAnotherPayee() {
    const days = yield* daysAfter(
      [{ date: "2026-04-04", payee: "Bakery" }, { date: "2026-04-09" }, { date: "2026-04-11" }],
      [["2026-04-13,Bakery,", "2026-04-07,Bakery,", "2026-04-01,Rewe,"]],
    );
    expect(days).toEqual(["01 Rewe", "04 Bakery", "09 ", "11 Bakery"]);
  }),
);

it.effect("finds what a row matched after undoing a delete, and after a merge", () =>
  Effect.gen(function* findsWhatARowMatchedAfter() {
    const files = [plain("14"), plain("16")];
    yield* s.call("import_transactions", { account, ...statement(...files) });
    const { rows } = yield* s.call("list_transactions", { account });
    const [late, early] = rows.map((row) => row.transactionId);
    yield* s.call("delete_transactions", { ids: [present(late)] });
    yield* s.call("undo");
    const again = yield* s.call("import_transactions", { account, ...statement(plain("16")) });
    expect(again.skipped).toEqual([late]);
    yield* s.call("merge_transactions", { keep: present(early), drop: present(late) });
    const merged = yield* s.call("import_transactions", { account, ...statement(...files) });
    expect(merged).toMatchObject({ added: [], updated: [] });
  }),
);

it.effect("keeps two alike purchases of a day that have ids of their own", () =>
  Effect.gen(function* keepsTwoAlikePurchasesOfA() {
    for (const importedId of ["A", "B", "C"]) {
      const { added } = yield* s.call("import_transactions", {
        account,
        rows: [{ date: "2026-06-05", amount: -290, payee: "Subway", importedId }],
      });
      expect(added).toHaveLength(1);
    }
  }),
);

it.effect("keeps what can be redone when every row is a duplicate", () =>
  Effect.gen(function* keepsWhatCanBeRedoneWhen() {
    const row = { date: "2026-06-05", amount: -450, payee: "Rewe" };
    const first = yield* s.call("import_transactions", {
      account,
      rows: [{ ...row, importedId: "A" }],
    });
    const [id] = first.added;
    yield* s.call("update_transaction", { id: present(id), account, notes: "mine" });
    yield* s.call("undo");
    const alike = yield* s.call("import_transactions", {
      account,
      rows: [{ ...row, date: "2026-06-06" }],
    });
    expect(alike.skipped).toEqual([id]);
    yield* s.call("redo");
    const { rows } = yield* s.call("list_transactions", { account });
    expect(rows.map((each) => each.notes)).toEqual(["mine"]);
    yield* s.call("undo");
    yield* s.call("undo");
    expect((yield* s.call("list_transactions", { account })).rows).toEqual([]);
    yield* s.call("redo");
    expect((yield* s.call("list_transactions", { account })).rows).toHaveLength(1);
  }),
);

it.effect("leaves two lines merged by hand one transaction", () =>
  Effect.gen(function* leavesTwoLinesMergedByHand() {
    const rows = ["A", "B"].map((importedId) => ({
      date: "2026-06-05",
      amount: -290,
      payee: "Subway",
      importedId,
    }));
    const { added } = yield* s.call("import_transactions", { account, rows });
    yield* s.call("merge_transactions", { keep: present(added[0]), drop: present(added[1]) });
    const again = yield* s.call("import_transactions", { account, rows });
    expect(again).toMatchObject({ added: [], updated: [] });
  }),
);

const withCategory = Effect.gen(function* withCategory() {
  const group = yield* s.call("create_category_group", { name: "Living" });
  return (yield* s.call("create_category", { name: "Food", groupId: group.id })).id;
});

const entered = (payee: string) =>
  s.call("create_transaction", { date: "2026-06-09", account, amount: 2500, payee });

it.effect("does not apply a rule that the first import taught", () =>
  Effect.gen(function* doesNotApplyALearnedRule() {
    const food = yield* withCategory;
    for (let n = 0; n < 4; n += 1) {
      yield* entered("Aldi");
    }
    yield* s.call("create_rule", {
      conditions: [{ field: "imported_payee", op: "contains", value: "e" }],
      actions: [{ op: "set", field: "category", value: food }],
      recategorize: false,
    });
    const input = {
      account,
      fileName: "bank.csv",
      content: [
        "Date,Payee,Notes,Amount",
        ...["REWE", "Aldi", "REWE", "REWE"].map((payee) => `2026-06-09,${payee},,25.00`),
      ].join("\n"),
    };
    const first = yield* s.call("import_transactions", input);
    expect(first.updated).toHaveLength(4);
    const { rows } = yield* s.call("list_transactions", { account });
    expect(yield* s.call("import_transactions", input)).toMatchObject({ added: [], updated: [] });
    expect((yield* s.call("list_transactions", { account })).rows).toEqual(rows);
  }),
);

it.effect.each([{ importedId: "F1" }, {}])(
  "writes nothing a newer rule gives on a row it took before: %j",
  (id) =>
    Effect.gen(function* writesNothingARuleGives() {
      const food = yield* withCategory;
      const savings = (yield* s.call("create_account", { name: "Savings" })).id;
      const input = {
        account,
        rows: [
          { date: "2026-06-01", amount: -500, payee: "Aldi", cleared: false, ...id },
          { date: "2026-06-02", amount: -600 },
          { date: "2026-06-03", amount: -700, payee: "Put aside" },
        ],
      };
      yield* s.call("import_transactions", input);
      const { rows } = yield* s.call("list_transactions", { account });
      const gives = (amount: number, field: "category" | "notes" | "payee", value: string) =>
        s.call("create_rule", {
          conditions: [{ field: "amount", op: "is", value: amount }],
          actions: [
            { op: "set", field, value },
            { op: "set", field: "cleared", value: true },
          ],
          recategorize: false,
        });
      yield* gives(-500, "category", food);
      yield* gives(-500, "notes", "ruled");
      yield* gives(-600, "payee", (yield* s.call("create_payee", { name: "Named" })).id);
      yield* s.call("create_rule", {
        conditions: [{ field: "amount", op: "is", value: -700 }],
        actions: [{ op: "set", field: "transfer_account", value: savings }],
      });
      expect(yield* s.call("import_transactions", input)).toMatchObject({ added: [], updated: [] });
      expect((yield* s.call("list_transactions", { account })).rows).toEqual(rows);
      expect(
        yield* s.call("pending_rule_categories"),
        "Apply rules offers the category",
      ).toMatchObject({ transactions: [{ category: food }] });
    }),
);

it.effect("does not put back what a rule took away the first time", () =>
  Effect.gen(function* doesNotPutBack() {
    yield* s.call("create_rule", {
      conditions: [{ field: "amount", op: "is", value: -500 }],
      actions: [
        { op: "set", field: "notes", value: "" },
        { op: "set", field: "cleared", value: false },
      ],
    });
    const input = {
      account,
      rows: [{ date: "2026-06-01", amount: -500, payee: "Aldi", notes: "card 12" }],
    };
    yield* s.call("import_transactions", input);
    const { rows } = yield* s.call("list_transactions", { account });
    expect(yield* s.call("import_transactions", input)).toMatchObject({ added: [], updated: [] });
    expect((yield* s.call("list_transactions", { account })).rows).toEqual(rows);
  }),
);

it.effect(
  "still takes a note that is new in the file, and fills in an entry it first matches",
  () =>
    Effect.gen(function* stillTakesWhatIsNew() {
      const food = yield* withCategory;
      const row = { date: "2026-06-01", amount: -500, payee: "Aldi", importedId: "F1" };
      const first = yield* s.call("import_transactions", { account, rows: [row] });
      yield* s.call("create_rule", {
        conditions: [{ field: "imported_payee", op: "is", value: "Aldi" }],
        actions: [{ op: "set", field: "category", value: food }],
        recategorize: false,
      });
      const byHand = yield* entered("Aldi");
      const again = yield* s.call("import_transactions", {
        account,
        rows: [
          { ...row, notes: "card 12" },
          { date: "2026-06-09", amount: 2500, payee: "Aldi" },
        ],
      });
      expect(again.updated.toSorted((a, b) => a.localeCompare(b))).toEqual(
        [present(first.added[0]), byHand.id].toSorted((a, b) => a.localeCompare(b)),
      );
      const known = yield* s.call("get_transaction", { id: present(first.added[0]) });
      expect(known.notes).toBe("card 12");
      expect(known.postings.map((each) => each.accountId)).not.toContain(food);
      const matched = yield* s.call("get_transaction", { id: byHand.id });
      expect(matched.postings.map((each) => each.accountId)).toContain(food);
    }),
);
