import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { DatabaseSync } from "node:sqlite";
import "./purchases-on.ts";
import { inBook, present, scratch } from "./helpers.ts";

const filledBook = Effect.gen(function* filledBook() {
  const s = yield* scratch;
  const { id: book, file } = yield* s.call("create_book", { name: "Test" });
  const call = inBook(
    () => s,
    () => book,
  );
  const text = { description: "Words" };
  const { id: account } = yield* call("create_account", { name: "Checking", balance: 5000 });
  const { id: group } = yield* call("create_category_group", { name: "Home", ...text });
  const { id: category } = yield* call("create_category", {
    name: "Rent",
    groupId: group,
    ...text,
  });
  const { id: payee } = yield* call("create_payee", { name: "Landlord", ...text });
  const { id: tag } = yield* call("create_tag", { tag: "flat", color: "#ffffff", ...text });
  const { id: transaction } = yield* call("create_transaction", {
    account,
    amount: -900,
    date: "2026-06-01",
    payee: "Landlord",
    notes: "June",
  });
  const { id: schedule } = yield* call("create_schedule", {
    name: "Rent",
    account,
    amount: -900,
    date: "2026-06-01",
    frequency: "monthly",
    notes: "By card",
  });
  const { id: itemCategory } = yield* call("create_item_category", {
    name: "Food",
    budgetCategoryId: category,
  });
  const { id: product } = yield* call("create_product", { name: "Milk", notes: "Whole" });
  const { receipt } = yield* call("create_receipt", {
    date: "2026-06-01",
    total: 300,
    notes: "Paper",
    adjustments: [{ kind: "discount", amount: -100, description: "Coupon" }],
  });
  const undoSteps = () => {
    const client = new DatabaseSync(file, { readOnly: true });
    const rows = client.prepare("SELECT count(DISTINCT group_id) AS steps FROM undo_log").get();
    client.close();
    return rows?.steps;
  };
  return {
    s,
    book,
    call,
    undoSteps,
    ids: {
      update_account: account,
      update_category_group: group,
      update_category: category,
      update_payee: payee,
      update_tag: tag,
      update_transaction: transaction,
      update_schedule: schedule,
      update_item_category: itemCategory,
      update_product: product,
      update_receipt: receipt.id,
      update_receipt_adjustment: present(receipt.adjustments[0]).id,
    },
  };
});

describe("updating a row by the fields given", () => {
  it.effect("writes nothing and takes no undo step when none is given", () =>
    Effect.gen(function* nothingGiven() {
      const { s, book, undoSteps, ids } = yield* filledBook;
      const before = undoSteps();
      for (const [operation, id] of Object.entries(ids)) {
        yield* s.run(operation, { book, id });
        expect(undoSteps(), operation).toBe(before);
      }
    }),
  );

  it.effect("clears a field given as null and keeps the ones left out", () =>
    Effect.gen(function* nullClears() {
      const { call, ids } = yield* filledBook;
      const cleared = { description: null };
      expect({
        group: yield* call("update_category_group", { id: ids.update_category_group, ...cleared }),
        category: yield* call("update_category", { id: ids.update_category, ...cleared }),
        payee: yield* call("update_payee", { id: ids.update_payee, ...cleared }),
        tag: yield* call("update_tag", { id: ids.update_tag, ...cleared }),
        schedule: yield* call("update_schedule", { id: ids.update_schedule, name: null }),
        transaction: yield* call("update_transaction", { id: ids.update_transaction, notes: null }),
        product: yield* call("update_product", { id: ids.update_product, notes: null }),
        receipt: yield* call("update_receipt", { id: ids.update_receipt, notes: null }),
        itemCategory: yield* call("update_item_category", {
          id: ids.update_item_category,
          budgetCategoryId: null,
        }),
      }).toMatchObject({
        group: { name: "Home", description: null },
        category: { name: "Rent", description: null },
        payee: { name: "Landlord", description: null, learnCategories: true },
        tag: { tag: "flat", color: "#ffffff", description: null },
        schedule: { name: null, notes: "By card", completed: false },
        transaction: { payee: "Landlord", notes: null },
        product: { name: "Milk", notes: null },
        receipt: { total: 300, notes: null },
        itemCategory: { name: "Food", budgetCategoryId: null },
      });
    }),
  );

  it.effect("writes the fields given", () =>
    Effect.gen(function* fieldsGiven() {
      const { call, ids } = yield* filledBook;
      expect({
        account: yield* call("update_account", { id: ids.update_account, onBudget: false }),
        category: yield* call("update_category", { id: ids.update_category, name: "Mortgage" }),
        payee: yield* call("update_payee", { id: ids.update_payee, favorite: true }),
      }).toMatchObject({
        account: { onBudget: false },
        category: { name: "Mortgage" },
        payee: { favorite: true },
      });
    }),
  );

  it.effect("stores every setting of a book", () =>
    Effect.gen(function* everySetting() {
      const { call } = yield* filledBook;
      const settings = {
        name: "Household",
        currency: "CHF",
        budgetType: "tracking",
        numberFormat: "apostrophe-dot",
        dateFormat: "dd.MM.yyyy",
        firstDayOfWeek: 1,
        hideFraction: true,
        categoryDepth: 4,
        autoApplyReceipts: true,
        bankAutoSync: true,
      } as const;
      const before = (yield* call("get_book")).settings;
      for (const [name, value] of Object.entries(settings)) {
        expect(before, `${name} starts as something else`).not.toHaveProperty(name, value);
      }
      yield* call("update_book", settings);
      expect((yield* call("get_book")).settings).toMatchObject(settings);
    }),
  );
});
