import { Context, Effect, Schema } from "effect";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { dayToInt } from "@reeve/contract/rules";
import { Books } from "../src/books.ts";
import type { TemplateCategory } from "../src/templates/context.ts";
import { bookSchedules } from "../src/templates/env.ts";
import { parse, months } from "../src/templates/months.ts";
import { getNextDate } from "../src/templates/recur.ts";
import type { DateCondition } from "../src/templates/recur.ts";
import { runScheduleForecast } from "../src/templates/schedule.ts";
import type { ScheduleTemplate } from "../src/templates/types.ts";
import { localNoon, scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

const decodeNextDate = Schema.decodeUnknownSync(Schema.Struct({ next_date: Schema.Finite }));

type ScheduleStart = BookInput<"create_schedule">["date"];

const recurrence = (start: string, frequency: "monthly" | "yearly" = "monthly") => ({
  start,
  frequency,
  interval: 1,
  patterns: [],
  skipWeekend: false,
  weekendSolveMode: "after" as const,
  endMode: "never" as const,
});

const insertSchedule = (
  db: DatabaseSync,
  input: {
    id: string;
    name: string;
    account: string;
    amount: number;
    date: DateCondition["value"];
    today: string;
  },
) => {
  const conditions = [
    { op: "is", field: "account", value: input.account },
    { op: "is", field: "amount", value: input.amount },
    { op: "is", field: "date", value: input.date },
  ];

  const next = getNextDate({ op: "is", value: input.date }, parse(input.today));
  db.prepare(
    "INSERT INTO rules (id, stage, conditions_op, conditions, actions, created_at) VALUES (?, 'pre', 'and', ?, ?, 0)",
  ).run(
    `rule-${input.id}`,
    JSON.stringify(conditions),
    JSON.stringify([{ op: "link-schedule", value: input.id }]),
  );
  db.prepare(
    "INSERT INTO schedules (id, name, rule_id, next_date, completed, posts_transaction, created_at) VALUES (?, ?, ?, ?, 0, 0, 0)",
  ).run(input.id, input.name, `rule-${input.id}`, next === null ? null : dayToInt(next));
};

const monthlyTemplate = (amount: number, priority = 1) =>
  `#template-${priority} ${amount} repeat every 1 months starting 2024-01-01`;

describe("Templates through the operations, on real books: ported from Actual's goal-template.test.ts, cleanup-template.test.ts and schedule-template.db.test.ts.", () => {
  let s: Scratch;

  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = Effect.fnUntraced(function* setup(
    opening: BookInput<"create_transaction">["amount"] = 100_000,
    month: BookInput<"get_budget">["month"] = "2024-01",
  ) {
    const book: string = (yield* s.call("create_book", { name: "Templates" })).id;
    const groups = yield* s.call("list_categories", { book });
    const all = groups.flatMap((group) => group.categories);
    const cat = (name: string) => all.find((category) => category.name === name);

    const checking = yield* s.call("create_account", {
      book,
      name: "Checking",
      balance: opening,
      date: `${month}-01`,
    });

    const note = (category: string, text: string | null) =>
      s.call("set_note", { book, id: present(cat(category)).id, note: text });

    const row = Effect.fnUntraced(function* row(category: string, at: string = month) {
      const view = yield* s.call("get_budget", { book, month: at });

      return present(view.months[0]).categories.find((c) => c.id === present(cat(category)).id);
    });

    const usual = groups.find((group) => group.name === "Usual Expenses");

    return { book, cat, checking, note, row, usual, groups };
  });

  const fileOf = (book: string) => new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));

  describe("apply templates to a group (applyMultipleCategoryTemplates)", () => {
    it.effect("writes per-category budgets and returns a success notification", () =>
      Effect.gen(function* writesPerCategoryBudgetsAndReturns() {
        const { book, note, row, usual } = yield* setup(100_000);
        yield* note("Food", monthlyTemplate(100));
        yield* note("Bills", monthlyTemplate(200));

        const result = yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });

        expect(
          result,
          "Opens the book's file beside the engine, to add schedules as the schedules domain stores them.",
        ).toEqual({
          month: "2024-01",
          message: "templates-applied",
          applied: 2,
          errors: [],
        });
        expect(present(yield* row("Food")).budgeted).toBe(10_000);
        expect(present(yield* row("Bills")).budgeted).toBe(20_000);
      }),
    );

    it.effect("clamps lower-priority categories when funds run out", () =>
      Effect.gen(function* clampsLowerPriorityCategoriesWhenFunds() {
        const { book, note, row, usual } = yield* setup(15_000);
        yield* note("Food", monthlyTemplate(100, 1));
        yield* note("Bills", monthlyTemplate(100, 2));
        yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });
        expect(
          present(yield* row("Food")).budgeted,
          "Only $150 available; Food (p1) wants $100, Bills (p2) wants $100.",
        ).toBe(10_000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );

    it.effect("returns an error notification when a template fails validation", () =>
      Effect.gen(function* returnsAnErrorNotificationWhenA() {
        const { book, note, row, usual } = yield* setup(100_000);
        yield* note("Food", "#template-1 1200 by 2023-12");

        const result = yield* s.call("apply_group_templates", {
          book,
          month: "2024-06",
          group: present(usual).id,
        });

        expect(result.message).toBe("template-errors");
        expect(result.errors).toEqual([
          "Food: Target month has passed, remove or update the target month",
        ]);
        expect(present(yield* row("Food", "2024-06")).budgeted).toBe(0);
      }),
    );

    it.effect("resets the goal of categories whose templates were removed", () =>
      Effect.gen(function* resetsTheGoalOfCategoriesWhose() {
        const { book, note, row, usual } = yield* setup(100_000);
        yield* note("Food", "#template 123.45");
        yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });
        expect(present(yield* row("Food")).goal).toBe(12_345);
        yield* note("Food", null);

        const result = yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });

        expect(result.message).toBe("templates-up-to-date");
        expect(present(yield* row("Food")).goal).toBe(null);
        expect(present(yield* row("Food")).budgeted).toBe(12_345);
      }),
    );

    it.effect("distributes remainder funds across categories by weight", () =>
      Effect.gen(function* distributesRemainderFundsAcrossCategoriesBy() {
        const { book, note, row, usual } = yield* setup(20_000);
        yield* note("Food", "#template remainder 3");
        yield* note("Bills", "#template remainder");
        yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });
        expect(present(yield* row("Food")).budgeted).toBe(15_000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );
  });

  describe("tracking budget priority handling (issue #8422)", () => {
    const tracking = Effect.fnUntraced(function* tracking(budgetedIncome: number) {
      const openingBalanceMakesJanuaryABookMonth = 100;
      const context = yield* setup(openingBalanceMakesJanuaryABookMonth);
      yield* s.call("update_book", { book: context.book, budgetType: "tracking" });
      yield* s.call("set_budget", {
        book: context.book,
        month: "2024-01",
        category: present(context.cat("Income")).id,
        amount: budgetedIncome,
      });

      return context;
    });

    it.effect("funds a priority>0 template from the budgeted savings", () =>
      Effect.gen(function* fundsAPriority0TemplateFrom() {
        const { book, note, row, usual } = yield* tracking(100_000);
        yield* note("Food", monthlyTemplate(100));

        const result = yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });

        expect(result.message).toBe("templates-applied");
        expect(present(yield* row("Food")).budgeted).toBe(10_000);
      }),
    );

    it.effect("clamps lower-priority categories once the budgeted savings run out", () =>
      Effect.gen(function* clampsLowerPriorityCategoriesOnceThe() {
        const { book, note, row, usual } = yield* tracking(15_000);
        yield* note("Food", monthlyTemplate(100, 1));
        yield* note("Bills", monthlyTemplate(100, 2));
        yield* s.call("apply_group_templates", {
          book,
          month: "2024-01",
          group: present(usual).id,
        });
        expect(present(yield* row("Food")).budgeted).toBe(10_000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );
  });

  describe("apply templates to a month", () => {
    it.effect("skips categories that already have a non-zero budget", () =>
      Effect.gen(function* skipsCategoriesThatAlreadyHaveA() {
        const { book, cat, note, row } = yield* setup(100_000);
        yield* s.call("set_budget", {
          book,
          month: "2024-01",
          category: present(cat("Bills")).id,
          amount: 5000,
        });
        yield* note("Food", monthlyTemplate(100));
        yield* note("Bills", monthlyTemplate(200));
        const result = yield* s.call("apply_templates", { book, month: "2024-01" });
        expect(result.applied).toBe(1);
        expect(present(yield* row("Food")).budgeted).toBe(10_000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );

    it.effect("overwrites what is budgeted when asked", () =>
      Effect.gen(function* overwritesWhatIsBudgetedWhenAsked() {
        const { book, cat, note, row } = yield* setup(100_000);
        yield* s.call("set_budget", {
          book,
          month: "2024-01",
          category: present(cat("Bills")).id,
          amount: 5000,
        });
        yield* note("Food", monthlyTemplate(100));
        yield* note("Bills", monthlyTemplate(200));
        const result = yield* s.call("overwrite_templates", { book, month: "2024-01" });
        expect(result.applied).toBe(2);
        expect(present(yield* row("Bills")).budgeted).toBe(20_000);
      }),
    );

    it.effect("does not count what was budgeted by hand as the templates' to spend", () =>
      Effect.gen(function* doesNotCountWhatWasBudgeted() {
        const { book, cat, note, row } = yield* setup(35_000);
        yield* s.call("set_budget", {
          book,
          month: "2024-01",
          category: present(cat("Bills")).id,
          amount: 5000,
        });
        yield* note("Food", monthlyTemplate(300));
        yield* note("Bills", monthlyTemplate(100));
        yield* s.call("overwrite_templates", { book, month: "2024-01" });
        expect(
          present(yield* row("Food")).budgeted,
          "$300 in To Budget plus Bills' $50 budgeted by hand: the p1 templates get $350 to share.",
        ).toBe(30_000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );

    it.effect("applies one category's templates", () =>
      Effect.gen(function* appliesOneCategorySTemplates() {
        const { book, cat, note, row } = yield* setup(100_000);
        yield* note("Food", monthlyTemplate(100));
        yield* note("Bills", monthlyTemplate(200));
        yield* s.call("apply_category_templates", {
          book,
          month: "2024-01",
          category: present(cat("Food")).id,
        });
        expect(present(yield* row("Food")).budgeted).toBe(10_000);
        expect(present(yield* row("Bills")).budgeted).toBe(0);
      }),
    );

    it.effect("leaves hidden categories and income categories out of a whole month", () =>
      Effect.gen(function* leavesHiddenCategoriesAndIncomeCategories() {
        const { book, cat, note, row } = yield* setup(100_000);
        yield* s.call("update_category", { book, id: present(cat("General")).id, hidden: true });
        yield* note("General", monthlyTemplate(100));
        yield* note("Income", monthlyTemplate(100));
        const result = yield* s.call("apply_templates", { book, month: "2024-01" });
        expect(result.message).toBe("templates-up-to-date");
        expect(present(yield* row("General")).budgeted).toBe(0);
        expect(present(yield* row("Income")).budgeted).toBe(0);
      }),
    );

    it.effect("stores a #goal as the long goal without budgeting", () =>
      Effect.gen(function* storesAGoalAsTheLong() {
        const { book, cat, note, row } = yield* setup(100_000);
        yield* s.call("set_budget", {
          book,
          month: "2024-01",
          category: present(cat("Savings")).id,
          amount: 2500,
        });
        yield* note("Savings", "Rainy day fund\n#goal 1000");
        yield* s.call("overwrite_templates", { book, month: "2024-01" });
        const savings = yield* row("Savings");
        expect(savings).toMatchObject({ budgeted: 2500, goal: 100_000, longGoal: 1 });
      }),
    );

    it.effect("budgets a percentage of an income category", () =>
      Effect.gen(function* budgetsAPercentageOfAnIncome() {
        const { book, cat, checking, note, row } = yield* setup(0);
        yield* s.call("create_transaction", {
          book,
          date: "2024-01-05",
          account: checking.id,
          amount: 200_000,
          category: present(cat("Income")).id,
        });
        yield* note("Food", "#template 10% of Income");
        yield* s.call("apply_templates", { book, month: "2024-01" });
        expect(present(yield* row("Food")).budgeted).toBe(20_000);
      }),
    );

    it.effect("copies an earlier month's budget", () =>
      Effect.gen(function* copiesAnEarlierMonthSBudget() {
        const { book, cat, note, row } = yield* setup(100_000, "2023-12");
        yield* s.call("set_budget", {
          book,
          month: "2023-12",
          category: present(cat("Food")).id,
          amount: 4200,
        });
        yield* note("Food", "#template copy from 1 months ago");
        yield* s.call("apply_templates", { book, month: "2024-01" });
        expect(present(yield* row("Food")).budgeted).toBe(4200);
      }),
    );

    it.effect("averages the spending of the months before", () =>
      Effect.gen(function* averagesTheSpendingOfTheMonths() {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(localNoon("2024-05-15"));
        const { book, cat, checking, note, row } = yield* setup(100_000);

        for (const [day, amount] of [
          ["2024-02-10", -2000],
          ["2024-03-10", -3000],
          ["2024-04-10", -4000],
        ] as const) {
          yield* s.call("create_transaction", {
            book,
            date: day,
            account: checking.id,
            amount,
            category: present(cat("Food")).id,
          });
        }

        yield* note("Food", "#template average 3 months [increase 10%]");
        yield* s.call("apply_templates", { book, month: "2024-05" });
        expect(present(yield* row("Food", "2024-05")).budgeted).toBe(3300);
      }),
    );

    it.effect("is one undo step", () =>
      Effect.gen(function* isOneUndoStep() {
        const { book, note, row } = yield* setup(100_000);
        yield* note("Food", monthlyTemplate(100));
        yield* note("Bills", monthlyTemplate(200));
        yield* s.call("apply_templates", { book, month: "2024-01" });
        yield* s.call("undo", { book });
        expect(present(yield* row("Food")).budgeted).toBe(0);
        expect(present(yield* row("Bills")).budgeted).toBe(0);
      }),
    );

    it.effect("budgets a schedule template from the book's schedules", () =>
      Effect.gen(function* budgetsAScheduleTemplateFromThe() {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(localNoon("2024-01-02"));
        const { book, checking, note, row } = yield* setup(100_000);
        const db = fileOf(book);
        insertSchedule(db, {
          id: "rent",
          name: "Rent",
          account: checking.id,
          amount: -120_000,
          date: recurrence("2024-01-25"),
          today: "2024-01-02",
        });
        db.close();
        yield* note("Bills", "#template schedule Rent");
        const result = yield* s.call("apply_templates", { book, month: "2024-01" });
        expect(
          result.message,
          "Schedule templates run at priority 0, which To Budget does not clamp.",
        ).toBe("templates-applied");
        expect(yield* row("Bills")).toMatchObject({ budgeted: 120_000, goal: 120_000 });
      }),
    );
  });

  describe("check templates", () => {
    it.effect("reports lines that do not parse and schedules that do not exist", () =>
      Effect.gen(function* reportsLinesThatDoNotParse() {
        const { book, cat, checking, note } = yield* setup(0);
        yield* note("Food", "#template 10\n#template broken template");
        yield* note("Bills", "#template schedule Rent\n#template schedule Phone");
        const db = fileOf(book);
        insertSchedule(db, {
          id: "rent",
          name: "Rent",
          account: checking.id,
          amount: -1000,
          date: "2024-01-25",
          today: "2024-01-01",
        });
        db.close();
        expect(yield* s.call("check_templates", { book })).toEqual({
          ok: false,
          problems: [
            {
              category: present(cat("Food")).id,
              name: "Food",
              message: "Food: #template broken template",
            },
            {
              category: present(cat("Bills")).id,
              name: "Bills",
              message: 'Bills: Schedule "Phone" does not exist',
            },
          ],
        });
      }),
    );

    it.effect("passes when every template is fine", () =>
      Effect.gen(function* passesWhenEveryTemplateIsFine() {
        const { book, note } = yield* setup(0);
        yield* note("Food", "#template 10\nnot a template");
        expect(yield* s.call("check_templates", { book })).toEqual({ ok: true, problems: [] });
      }),
    );
  });

  describe("cleanup templates", () => {
    const pool = Effect.fnUntraced(function* pool(billsSpent: number) {
      const context = yield* setup(11_000);
      const { book, cat, checking, note } = context;
      yield* s.call("set_budget", {
        book,
        month: "2024-01",
        category: present(cat("Food")).id,
        amount: 6000,
      });
      yield* s.call("set_budget", {
        book,
        month: "2024-01",
        category: present(cat("Bills")).id,
        amount: 5000,
      });

      const spend = (category: string, amount: number) =>
        s.call("create_transaction", {
          book,
          date: "2024-01-10",
          account: checking.id,
          amount: -amount,
          category: present(cat(category)).id,
        });

      yield* spend("Food", 7500);
      yield* spend("Bills", billsSpent);
      yield* note("Food", "#cleanup Something sink");
      yield* note("Bills", "#cleanup something source");

      return context;
    });

    it.effect("does not drain a source whose balance is negative", () =>
      Effect.gen(function* doesNotDrainASourceWhose() {
        const { book, row } = yield* pool(6000);
        yield* s.call("cleanup_templates", { book, month: "2024-01" });
        expect(
          present(yield* row("Bills")).budgeted,
          "Food and Bills share a pool: Food is a sink, Bills a source. $110 is budgeted in full.",
        ).not.toBe(6000);
        expect(present(yield* row("Bills")).budgeted).toBe(5000);
      }),
    );

    it.effect("warns that the overspent source has no available funds", () =>
      Effect.gen(function* warnsThatTheOverspentSourceHas() {
        const { book } = yield* pool(6000);
        const result = yield* s.call("cleanup_templates", { book, month: "2024-01" });
        expect(result.message).toBe("cleanup-no-funds");
        expect(result.warnings).toContain("Bills does not have available funds.");
      }),
    );

    it.effect("still drains a source that has positive leftover funds", () =>
      Effect.gen(function* stillDrainsASourceThatHas() {
        const { book, row } = yield* pool(4000);
        const result = yield* s.call("cleanup_templates", { book, month: "2024-01" });
        expect(
          present(yield* row("Bills")).budgeted,
          "The source gives up its leftover (5000 - 1000), which the pool's sink takes.",
        ).toBe(4000);
        expect(present(yield* row("Food")).budgeted).toBe(7000);
        expect(result.warnings).not.toContain("Bills does not have available funds.");
      }),
    );

    it.effect(
      "returns global sources to To Budget, covers overspending, then fills sinks by weight",
      () =>
        Effect.gen(function* returnsGlobalSourcesToToBudget() {
          const { book, cat, checking, note, row } = yield* setup(20_000);

          const budget = (category: string, amount: number) =>
            s.call("set_budget", {
              book,
              month: "2024-01",
              category: present(cat(category)).id,
              amount,
            });

          yield* budget("Food", 5000);
          yield* budget("General", 5000);
          yield* budget("Bills", 5000);

          for (const [category, amount] of [
            ["Food", 2000],
            ["General", 7000],
          ] as const) {
            yield* s.call("create_transaction", {
              book,
              date: "2024-01-10",
              account: checking.id,
              amount: -amount,
              category: present(cat(category)).id,
            });
          }

          yield* note("Food", "#cleanup source");
          yield* note("Bills", "#cleanup sink 3");
          yield* note("Savings", "#cleanup sink");
          const result = yield* s.call("cleanup_templates", { book, month: "2024-01" });
          expect(
            result,
            "Food gives back $30, General's $20 overspending is covered, and the $60 left in To Budget goes 3:1 to Bills and Savings.",
          ).toMatchObject({ message: "cleanup-applied", sources: 1, sinks: 2 });
          expect(yield* row("Food")).toMatchObject({ budgeted: 2000, goal: 2000, longGoal: 0 });
          expect(present(yield* row("General")).budgeted).toBe(7000);
          expect(present(yield* row("Bills")).budgeted).toBe(9500);
          expect(present(yield* row("Savings")).budgeted).toBe(1500);
        }),
    );

    it.effect("warns about a group without sinks", () =>
      Effect.gen(function* warnsAboutAGroupWithoutSinks() {
        const { book, note } = yield* setup(0);
        yield* note("Food", "#cleanup Trips source");
        const result = yield* s.call("cleanup_templates", { book, month: "2024-01" });
        expect(result.warnings).toContain('Cleanup group "Trips" has no matching sink categories.');
      }),
    );

    it.effect("is for envelope budgets", () =>
      Effect.gen(function* isForEnvelopeBudgets() {
        const { book } = yield* setup(0);
        yield* s.call("update_book", { book, budgetType: "tracking" });
        expect((yield* s.fails("cleanup_templates", { book, month: "2024-01" }))._tag).toBe(
          "InvalidRequest",
        );
      }),
    );
  });

  const forecast = Effect.fnUntraced(function* forecast(
    book: string,
    templates: readonly ScheduleTemplate[],
    month: string,
    balance: number,
    category: TemplateCategory,
    today: string,
  ) {
    const opened = yield* Context.get(s.books, Books).open(book);

    return runScheduleForecast(templates, month, balance, 0, category, {
      isTracking: false,
      hideFraction: false,
      today,
      value: () => 0,
      carryover: () => false,
      categories: () => [],
      categoryAverage: () => 0,
      schedules: bookSchedules(opened),
    });
  });

  describe("schedule forecast against a real book", () => {
    const base = Effect.fnUntraced(function* base() {
      const book: string = (yield* s.call("create_book", { name: "Forecast" })).id;
      const groups = yield* s.call("list_categories", { book });
      const account = yield* s.call("create_account", { book, name: "Checking" });

      const create = Effect.fnUntraced(function* create(name: string) {
        const created = yield* s.call("create_category", {
          book,
          name,
          groupId: present(groups[0]).id,
        });

        return { id: created.id, name, isIncome: false };
      });

      const pay = Effect.fnUntraced(function* pay(
        schedule: string,
        date: string,
        amount: number,
        category: string | null,
      ) {
        const payment = { book, date, account: account.id, amount };

        const tx = yield* s.call(
          "create_transaction",
          category === null ? payment : { ...payment, category },
        );

        const db = fileOf(book);
        db.prepare("UPDATE transactions SET schedule_id = ? WHERE id = ?").run(schedule, tx.id);
        db.close();
      });

      const complete = (schedule: string) => {
        const db = fileOf(book);
        db.prepare("UPDATE schedules SET completed = 1 WHERE id = ?").run(schedule);
        db.close();
      };

      return { book, account, create, pay, complete };
    });

    const setUpRent = Effect.fnUntraced(function* setUpRent(
      today: string,
      start: ScheduleStart = "2024-01-25",
    ) {
      const context = yield* base();
      const category = yield* context.create("Rent");
      const date = recurrence(start);
      const db = fileOf(context.book);
      insertSchedule(db, {
        id: "rent",
        name: "Rent",
        account: context.account.id,
        amount: -10_000,
        date,
        today,
      });
      db.close();

      const payRent = (day: string, fromCategory: string | null = category.id) =>
        context.pay("rent", day, -10_000, fromCategory);

      const template: ScheduleTemplate = {
        type: "schedule",
        name: "Rent",
        scheduleId: "rent",
        priority: 0,
        directive: "template",
      };

      const advance = () => {
        const file = fileOf(context.book);

        const row = decodeNextDate(
          file.prepare("SELECT next_date FROM schedules WHERE id = 'rent'").get(),
        );

        const current = String(row.next_date).replace(
          /(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})/u,
          "$<year>-$<month>-$<day>",
        );

        const next = getNextDate({ op: "is", value: date }, parse(months.addDays(current, 1)));
        file
          .prepare("UPDATE schedules SET next_date = ? WHERE id = 'rent'")
          .run(dayToInt(present(next)));
        file.close();
      };

      return { ...context, category, payRent, template, advance };
    });

    const setUpOneTimeBills = Effect.fnUntraced(function* setUpOneTimeBills(today: string) {
      const context = yield* base();
      const category = yield* context.create("Annual bills");
      const db = fileOf(context.book);

      const bills = [
        { name: "Bill A", id: "bill-a", date: "2026-10-01", amount: -10_000 },
        { name: "Bill B", id: "bill-b", date: "2026-11-01", amount: -9000 },
      ];

      for (const bill of bills) {
        insertSchedule(db, {
          id: bill.id,
          name: bill.name,
          account: context.account.id,
          amount: bill.amount,
          date: bill.date,
          today,
        });
      }

      db.close();

      const templates: ScheduleTemplate[] = bills.map((bill) => ({
        type: "schedule",
        name: bill.name,
        scheduleId: bill.id,
        priority: 0,
        directive: "template",
      }));

      const other = yield* context.create("Other bills");

      const payBill = (
        id: string,
        day: string,
        amount: number,
        fromCategory: string | null = category.id,
      ) => context.pay(id, day, amount, fromCategory);

      return { ...context, category, otherCategoryId: other.id, templates, payBill };
    });

    it.effect("ignores payments dated after today when re-running a past month", () =>
      Effect.gen(function* ignoresPaymentsDatedAfterTodayWhen() {
        const today = "2024-09-15";
        const { book, category, payRent, template } = yield* setUpRent(today);
        yield* payRent("2024-06-25");
        yield* payRent("2024-09-25");
        yield* payRent("2024-10-25");
        expect(
          (yield* forecast(book, [template], "2024-06", 0, category, today)).toBudget,
          "Ported from schedule-template.db.test.ts: the forecast's transaction queries run on SQLite.",
        ).toBe(10_000);
      }),
    );

    it.effect("ignores future-dated payments when budgeting the current month", () =>
      Effect.gen(function* ignoresFutureDatedPaymentsWhenBudgeting() {
        const today = "2024-09-15";
        const { book, category, payRent, template } = yield* setUpRent(today);
        yield* payRent("2024-09-25");
        yield* payRent("2024-10-25");
        expect((yield* forecast(book, [template], "2024-09", 0, category, today)).toBudget).toBe(
          10_000,
        );
      }),
    );

    it.effect("does not charge a bill paid early in the previous month when budgeting ahead", () =>
      Effect.gen(function* doesNotChargeABillPaid() {
        const today = "2024-10-26";
        const { book, category, payRent, template } = yield* setUpRent(today, "2024-01-01");
        yield* payRent("2024-10-01");
        yield* payRent("2024-10-25");
        expect((yield* forecast(book, [template], "2024-11", 0, category, today)).toBudget).toBe(
          5000,
        );
      }),
    );

    it.effect(
      "does not charge a bill paid early in the previous month when budgeting the current month",
      () =>
        Effect.gen(function* doesNotChargeABillPaid() {
          const today = "2024-10-15";
          const { book, category, payRent, template } = yield* setUpRent(today, "2024-01-01");
          yield* payRent("2024-09-29");
          expect((yield* forecast(book, [template], "2024-10", 0, category, today)).toBudget).toBe(
            5000,
          );
        }),
    );

    it.effect("reserves an unposted one-time bill from an earlier month when budgeting ahead", () =>
      Effect.gen(function* reservesAnUnpostedOneTimeBill() {
        const today = "2026-09-22";
        const { book, category, templates } = yield* setUpOneTimeBills(today);
        const result = yield* forecast(book, templates, "2026-11", 15_334, category, today);
        expect(result.toBudget).toBe(3666);
        expect([...result.perScheduleMonthly.values()].every(Number.isFinite)).toBe(true);
      }),
    );

    it.effect("does not reserve a one-time bill from an earlier month once it has posted", () =>
      Effect.gen(function* doesNotReserveAOneTime() {
        const today = "2026-09-22";
        const { book, category, payBill, templates } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        expect((yield* forecast(book, templates, "2026-11", 5334, category, today)).toBudget).toBe(
          3666,
        );
      }),
    );

    it.effect("still reserves a one-time bill when its only payment sits in another category", () =>
      Effect.gen(function* stillReservesAOneTimeBill() {
        const today = "2026-09-22";

        const { book, category, otherCategoryId, payBill, templates } =
          yield* setUpOneTimeBills(today);

        yield* payBill("bill-a", "2026-10-01", -10_000, otherCategoryId);
        expect(
          (yield* forecast(book, templates, "2026-11", 15_334, category, today)).toBudget,
        ).toBe(3666);
      }),
    );

    it.effect("covers a one-time bill that posted and completed this month", () =>
      Effect.gen(function* coversAOneTimeBillThat() {
        const today = "2026-10-03";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        complete("bill-a");
        expect(
          (yield* forecast(book, [present(templates[0])], "2026-10", 7500, category, today))
            .toBudget,
        ).toBe(2500);
      }),
    );

    it.effect("covers a completed full-flag bill that posted this month", () =>
      Effect.gen(function* coversACompletedFullFlagBill() {
        const today = "2026-10-03";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        complete("bill-a");
        expect(
          (yield* forecast(
            book,
            [{ ...present(templates[0]), full: true }],
            "2026-10",
            7500,
            category,
            today,
          )).toBudget,
        ).toBe(2500);
      }),
    );

    it.effect("asks a past month for the same amount before and after a schedule completes", () =>
      Effect.gen(function* asksAPastMonthForThe() {
        const today = "2026-10-03";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        complete("bill-a");
        expect((yield* forecast(book, templates, "2026-08", 0, category, today)).toBudget).toBe(
          4750,
        );
      }),
    );

    it.effect("counts a completed schedule payment dated later this month", () =>
      Effect.gen(function* countsACompletedSchedulePaymentDated() {
        const today = "2026-10-03";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-20", -10_000);
        complete("bill-a");
        expect(
          (yield* forecast(book, [present(templates[0])], "2026-10", 7500, category, today))
            .toBudget,
        ).toBe(2500);
      }),
    );

    it.effect(
      "reserves a completed bill whose payment is not in this category when budgeting ahead",
      () =>
        Effect.gen(function* reservesACompletedBillWhosePayment() {
          const today = "2026-10-07";
          const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
          yield* payBill("bill-a", "2026-10-01", -10_000, null);
          complete("bill-a");
          expect(
            (yield* forecast(book, templates, "2026-11", 15_334, category, today)).toBudget,
          ).toBe(3666);
        }),
    );

    it.effect("counts a completed bill whose payment is dated after today", () =>
      Effect.gen(function* countsACompletedBillWhosePayment() {
        const today = "2026-10-07";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-b", "2026-11-01", -9000);
        complete("bill-b");
        expect(
          (yield* forecast(book, [present(templates[1])], "2026-11", 5334, category, today))
            .toBudget,
        ).toBe(3666);
      }),
    );

    it.effect("ignores a schedule completed long ago whose template line was never removed", () =>
      Effect.gen(function* ignoresAScheduleCompletedLongAgo() {
        const { book, category, template, complete } = yield* setUpRent("2024-06-01");
        complete("rent");
        expect(
          (yield* forecast(book, [template], "2026-10", 0, category, "2026-10-27")).toBudget,
        ).toBe(0);
      }),
    );

    it.effect("does not count a posted full-flag payment as this month's spending", () =>
      Effect.gen(function* doesNotCountAPostedFull() {
        const today = "2026-10-10";
        const { book, category, payBill, templates } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        expect(
          (yield* forecast(
            book,
            [{ ...present(templates[0]), full: true }, present(templates[1])],
            "2026-10",
            0,
            category,
            today,
          )).toBudget,
        ).toBe(10_000 + 4500);
      }),
    );

    it.effect("counts a completed schedule up to a payment entered after its next date", () =>
      Effect.gen(function* countsACompletedScheduleUpTo() {
        const { book, category, payRent, template, complete } = yield* setUpRent("2024-06-01");

        for (const day of ["2024-04-25", "2024-05-25", "2024-07-25", "2024-08-25"]) {
          yield* payRent(day);
        }

        complete("rent");
        expect(
          (yield* forecast(book, [template], "2024-08", 0, category, "2024-08-01")).toBudget,
        ).toBe(10_000);
      }),
    );

    it.effect("reserves nothing for a completed schedule when budgeting ahead", () =>
      Effect.gen(function* reservesNothingForACompletedSchedule() {
        const today = "2026-10-03";
        const { book, category, payBill, templates, complete } = yield* setUpOneTimeBills(today);
        yield* payBill("bill-a", "2026-10-01", -10_000);
        complete("bill-a");
        expect((yield* forecast(book, templates, "2026-11", 5334, category, today)).toBudget).toBe(
          3666,
        );
      }),
    );

    it.effect("splits among past one-time bills when no other schedule is left", () =>
      Effect.gen(function* splitsAmongPastOneTimeBills() {
        const today = "2026-09-22";
        const { book, category, templates } = yield* setUpOneTimeBills(today);

        const result = yield* forecast(
          book,
          [present(templates[0])],
          "2026-11",
          5000,
          category,
          today,
        );

        expect(result.toBudget).toBe(5000);
        expect(result.perScheduleMonthly.get(present(templates[0]))).toBe(5000);
      }),
    );

    it.effect(
      "reserves a bill whose linked payment is not categorized yet when budgeting ahead",
      () =>
        Effect.gen(function* reservesABillWhoseLinkedPayment() {
          const today = "2026-10-26";

          const { book, category, payRent, template, advance } = yield* setUpRent(
            today,
            "2026-10-22",
          );

          yield* payRent("2026-10-22", null);
          advance();
          expect(
            (yield* forecast(book, [template], "2026-11", 10_000, category, today)).toBudget,
          ).toBe(10_000);
        }),
    );

    it.effect("does not reserve a skipped occurrence when budgeting ahead", () =>
      Effect.gen(function* doesNotReserveASkippedOccurrence() {
        const today = "2026-10-26";
        const { book, category, template, advance } = yield* setUpRent(today, "2026-10-22");
        advance();
        expect(
          (yield* forecast(book, [template], "2026-11", 10_000, category, today)).toBudget,
        ).toBe(0);
      }),
    );

    it.effect("reserves a bill that has not posted yet this month when budgeting ahead", () =>
      Effect.gen(function* reservesABillThatHasNot() {
        const today = "2026-10-20";
        const { book, category, template } = yield* setUpRent(today, "2026-10-22");
        expect(
          (yield* forecast(book, [template], "2026-11", 10_000, category, today)).toBudget,
        ).toBe(10_000);
      }),
    );

    describe("with an unpaid full-flag bill when budgeting ahead", () => {
      const today = "2026-10-20";

      const setUp = Effect.fnUntraced(function* setUp() {
        const context = yield* setUpRent(today, "2026-01-25");
        const db = fileOf(context.book);
        insertSchedule(db, {
          id: "insurance",
          name: "Insurance",
          account: context.account.id,
          amount: -120_000,
          date: recurrence("2027-10-01", "yearly"),
          today,
        });
        db.close();

        const templates: ScheduleTemplate[] = [
          { ...context.template, full: true },
          {
            type: "schedule",
            name: "Insurance",
            scheduleId: "insurance",
            priority: 0,
            directive: "template",
          },
        ];

        return { ...context, templates };
      });

      it.effect("does not treat the full-flag bill's funding as surplus", () =>
        Effect.gen(function* doesNotTreatTheFullFlag() {
          const { book, category, templates } = yield* setUp();
          expect(
            (yield* forecast(book, templates, "2026-11", 10_000, category, today)).toBudget,
            "Rent ($100 on the 25th) is budgeted in full; Insurance ($1,200 a year from Oct 2027) is smoothed and has nothing saved yet, so it needs $100 a month.",
          ).toBe(20_000);
        }),
      );

      it.effect("asks the same once the full-flag bill has posted", () =>
        Effect.gen(function* asksTheSameOnceTheFull() {
          const { book, category, payRent, templates } = yield* setUp();
          yield* payRent("2026-10-20");
          expect((yield* forecast(book, templates, "2026-11", 0, category, today)).toBudget).toBe(
            20_000,
          );
        }),
      );
    });
  });
});
