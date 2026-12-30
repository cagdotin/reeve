import { Effect } from "effect";
import { addDays, today } from "@reeve/contract/rules";
import { vi } from "vitest";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Output, Scratch } from "./helpers.ts";

vi.mock("@reeve/contract/features", () => ({ FEATURES: { purchases: true } }));

const A_RECEIPT_TOTAL_IS_NEVER_ZERO_SO_A_FREE_LINE_SITS_ON_100 = 100;

let s: Scratch;

let book: string;

let checking: string;

let food: string;

let general: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    const groups = yield* s.call("list_categories", { book });

    const named = (name: string) =>
      present(present(groups[0]).categories.find((c) => c.name === name)).id;

    food = named("Food");
    general = named("General");
  }),
);

const dayBefore = (days: number, from = today()) => addDays(from, -days);

const product = (name: string, input: Record<string, unknown> = {}) =>
  s.call("create_product", { book, name, ...input });

const buy = (
  date: string,
  payee: string,
  productId: string | null,
  lineTotal: number,
  text = "Line",
) =>
  s
    .call("create_receipt", {
      book,
      date,
      payee,
      total: lineTotal === 0 ? A_RECEIPT_TOTAL_IS_NEVER_ZERO_SO_A_FREE_LINE_SITS_ON_100 : lineTotal,
      lines: [{ text, lineTotal, ...(productId === null ? {} : { productId }) }],
    })
    .pipe(Effect.map((result) => result.receipt));

const activity = (input: BookInput<"product_activity"> = {}) =>
  s.call("product_activity", { book, ...input });

const rowOf = (overview: Output<"product_activity">, id: string) =>
  present(overview.products.find((row) => row.id === id));
const get = (id: string) => s.call("get_receipt", { book, id });

describe("what deleting a product does to its kinds' lines, as the dialog says it", () => {
  const DAY = "2026-10-10";

  const spent = Effect.fnUntraced(function* spent(category: string) {
    const view = yield* s.call("get_budget", { book, month: "2026-10" });

    return Math.abs(
      present(present(view.months[0]).categories.find((c) => c.id === category)).spent,
    );
  });
  const applied = Effect.fnUntraced(function* applied(options: {
    grand: boolean;
    on: "kind" | "mid";
    auto: boolean;
  }) {
    if (options.auto) {
      yield* s.call("update_book", { book, autoApplyReceipts: true });
    }

    const foodItems = yield* s.call("create_item_category", {
      book,
      name: "Food items",
      budgetCategoryId: food,
    });

    const generalItems = yield* s.call("create_item_category", {
      book,
      name: "General items",
      budgetCategoryId: general,
    });

    const grand = options.grand
      ? yield* product("Grand", { itemCategoryId: generalItems.id })
      : null;

    const mid = yield* product("Mid", {
      itemCategoryId: foodItems.id,
      ...(grand === null ? {} : { parentId: grand.id }),
    });

    const kind = yield* product("Kind", { parentId: mid.id });

    const tx = yield* s.call("create_transaction", {
      book,
      account: checking,
      date: DAY,
      amount: -1000,
      payee: "Grocer",
    });

    const { receipt } = yield* s.call("create_receipt", {
      book,
      date: DAY,
      payee: "Grocer",
      total: 1000,
      lines: [
        { text: "Thing", lineTotal: 1000, productId: options.on === "kind" ? kind.id : mid.id },
      ],
      payments: [{ transactionId: tx.id }],
    });

    if (!options.auto) {
      yield* s.call("apply_receipt_to_transaction", { book, id: receipt.id });
    }

    expect(
      (yield* get(receipt.id)).status.applied,
      "Mid (Food) with Kind under it, optionally under Grand (General), a line on `on`, applied.",
    ).toBe(true);
    expect(yield* spent(food)).toBe(1000);

    return { mid, kind, receipt };
  });

  it.effect("with auto-apply on, a kind's category changes and the split follows", () =>
    Effect.gen(function* withAutoApplyOnAKind() {
      const { mid, receipt } = yield* applied({ grand: true, on: "kind", auto: true });
      yield* s.call("delete_product", { book, id: mid.id });
      expect(yield* spent(food)).toBe(0);
      expect(yield* spent(general)).toBe(1000);
      expect((yield* get(receipt.id)).status.applied).toBe(true);
    }),
  );

  it.effect("with auto-apply off, the split stays and the receipt stops counting as applied", () =>
    Effect.gen(function* withAutoApplyOffTheSplit() {
      const { mid, receipt } = yield* applied({ grand: true, on: "kind", auto: false });
      yield* s.call("delete_product", { book, id: mid.id });
      expect(yield* spent(food)).toBe(1000);
      const { status } = yield* get(receipt.id);
      expect(status.categorized).toBe(true);
      expect(status.applied).toBe(false);
    }),
  );

  it.effect.each([true, false])(
    "with nothing above, a kind loses its category and the split stays (auto %s)",
    (auto) =>
      Effect.gen(function* withNothingAboveAKindLoses() {
        const { mid, receipt } = yield* applied({ grand: false, on: "kind", auto });
        yield* s.call("delete_product", { book, id: mid.id });
        expect(yield* spent(food)).toBe(1000);
        const { status } = yield* get(receipt.id);
        expect(status.categorized).toBe(false);
        expect(status.applied).toBe(false);
      }),
  );

  it.effect("with auto-apply on, a receipt this makes ready is applied", () =>
    Effect.gen(function* withAutoApplyOnAReceipt() {
      yield* s.call("update_book", { book, autoApplyReceipts: true });
      const noBudget = yield* s.call("create_item_category", { book, name: "No budget" });

      const generalItems = yield* s.call("create_item_category", {
        book,
        name: "General items",
        budgetCategoryId: general,
      });

      const grand = yield* product("Grand", { itemCategoryId: generalItems.id });
      const mid = yield* product("Mid", { itemCategoryId: noBudget.id, parentId: grand.id });
      const kind = yield* product("Kind", { parentId: mid.id });

      const tx = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: DAY,
        amount: -1000,
        payee: "Grocer",
      });

      const { receipt } = yield* s.call("create_receipt", {
        book,
        date: DAY,
        payee: "Grocer",
        total: 1000,
        lines: [{ text: "Thing", lineTotal: 1000, productId: kind.id }],
        payments: [{ transactionId: tx.id }],
      });

      expect(receipt.status.applied).toBe(false);
      yield* s.call("delete_product", { book, id: mid.id });
      expect((yield* get(receipt.id)).status.applied).toBe(true);
      expect(yield* spent(general)).toBe(1000);
    }),
  );

  it.effect.each([true, false])(
    "its own lines lose the category and the split stays (auto %s)",
    (auto) =>
      Effect.gen(function* itsOwnLinesLoseTheCategory() {
        const { mid, receipt } = yield* applied({ grand: true, on: "mid", auto });
        yield* s.call("delete_product", { book, id: mid.id });
        expect(yield* spent(food)).toBe(1000);
        const view = yield* get(receipt.id);
        expect(present(view.lines[0]).productId).toBeNull();
        expect(view.status.categorized).toBe(false);
        expect(view.status.applied).toBe(false);
      }),
  );
});

describe("cheapest_stores", () => {
  it.effect("leaves out free lines and coupons, and a store with nothing else", () =>
    Effect.gen(function* leavesOutFreeLinesAndCoupons() {
      const tea = yield* product("Tea");
      yield* buy(dayBefore(5), "Shop", tea.id, 200);
      yield* buy(dayBefore(4), "Freebie", tea.id, 0);
      yield* buy(dayBefore(3), "Couponer", tea.id, -100);
      yield* buy(dayBefore(2), "Mixed", tea.id, 300);
      yield* buy(dayBefore(1), "Mixed", tea.id, 0);
      const stores = yield* s.call("cheapest_stores", { book, id: tea.id });
      expect(stores.map((each) => each.payee)).toEqual(["Shop", "Mixed"]);
      expect(present(stores[1]).latest).toBe(300);
      expect(present(stores[1]).average).toBe(300);
      expect(present(stores[1]).purchases).toBe(1);
    }),
  );
});

describe("price changes skip free and discount lines", () => {
  const seedTea = Effect.fnUntraced(function* seedTea() {
    const tea = yield* product("Tea");
    yield* buy(dayBefore(30), "Shop", tea.id, 200);
    yield* buy(dayBefore(20), "Shop", tea.id, 0);
    yield* buy(dayBefore(10), "Shop", tea.id, 200);

    return tea;
  });

  const seedSoap = Effect.fnUntraced(function* seedSoap() {
    const soap = yield* product("Soap");
    yield* buy(dayBefore(30), "Shop", soap.id, 300);
    yield* buy(dayBefore(20), "Shop", soap.id, 400);
    yield* buy(dayBefore(10), "Shop", soap.id, -50);

    return soap;
  });

  it.effect("a free line in the history does not lower the average or read as the one before", () =>
    Effect.gen(function* aFreeLineInTheHistory() {
      const tea = yield* seedTea();
      expect(rowOf(yield* activity(), tea.id).change).toBeNull();
      expect(rowOf(yield* activity({ compareTo: "previous" }), tea.id).change).toBeNull();
      expect(yield* s.call("price_changes", { book, compareTo: "average" })).toEqual([]);
      expect(yield* s.call("price_changes", { book })).toEqual([]);
    }),
  );

  it.effect("a discount line is not the latest price, so the last real move still shows", () =>
    Effect.gen(function* aDiscountLineIsNotThe() {
      const soap = yield* seedSoap();
      const { change } = rowOf(yield* activity({ compareTo: "previous" }), soap.id);
      expect(change).toMatchObject({ before: 300, latest: 400 });
      const [old] = yield* s.call("price_changes", { book });
      expect(old).toMatchObject({ before: 300, changePct: 33.33 });
      expect(present(old).latest.pricePerBase).toBe(400);
    }),
  );
});

describe("the range's windows", () => {
  it.effect("compares with the days before the range however long ago the last purchase", () =>
    Effect.gen(function* comparesWithTheDaysBeforeThe() {
      const butter = yield* product("Butter");
      const since = dayBefore(30);
      yield* buy(dayBefore(20, since), "Shop", butter.id, 100);
      yield* buy(dayBefore(-3, since), "Shop", butter.id, 150);
      const { change } = rowOf(yield* activity({ since }), butter.id);
      expect(change).toMatchObject({ before: 100, latest: 150, changePct: 50 });
    }),
  );

  it.effect("counts as many days before the range as in it", () =>
    Effect.gen(function* countsAsManyDaysBeforeThe() {
      const milk = yield* product("Milk");
      const since = dayBefore(9);
      yield* buy(dayBefore(19), "Shop", milk.id, 700);
      yield* buy(dayBefore(20), "Shop", milk.id, 900);
      const { summary } = yield* activity({ since });
      expect(present(summary.previous).spent).toBe(700);
    }),
  );
});

describe("what is searched and what counts as named", () => {
  it.effect("sends the texts of a product's aliases, but not the rejected ones", () =>
    Effect.gen(function* sendsTheTextsOfAProduct() {
      const milk = yield* product("Milk");
      yield* s.call("create_alias", { book, productId: milk.id, text: "HMILCH 1L" });
      yield* s.call("reject_alias", { book, productId: milk.id, text: "OAT DRINK" });
      expect(rowOf(yield* activity(), milk.id).aliases).toEqual(["hmilch 1l"]);
    }),
  );

  it.effect("agrees between the check and the list of lines it opens", () =>
    Effect.gen(function* agreesBetweenTheCheckAndThe() {
      yield* product("Whole milk");
      yield* buy(dayBefore(3), "Shop", null, 100, "Whole milk");
      yield* buy(dayBefore(2), "Shop", null, 100, "Whole milk 1L");
      yield* buy(dayBefore(1), "Shop", null, 100, "Milk whole fresh");
      const { attention } = yield* activity();
      expect(attention.named).toBe(1);
      const named = yield* s.call("list_unassigned_lines", { book, named: true });
      expect(named.total).toBe(1);
      expect(named.lines.map((line) => line.text)).toEqual(["Whole milk"]);
      expect((yield* s.call("list_unassigned_lines", { book })).total).toBe(3);
    }),
  );
});
