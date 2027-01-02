import { Effect } from "effect";
import { addDays, today } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Output, Overrides, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
  }),
);

const dayBefore = (days: number) => addDays(today(), -days);

const product = (name: string, input: Partial<BookInput<"create_product">> = {}) =>
  s.call("create_product", { book, name, ...input });

const archivedProduct = Effect.fnUntraced(function* archivedProduct(name: string) {
  const { id } = yield* product(name);
  yield* s.call("update_product", { book, id, archived: true });
  return { id };
});

const buy = (
  date: string,
  payee: string,
  lines: NonNullable<BookInput<"create_receipt">["lines"]>,
  input: Overrides<"create_receipt", "date" | "payee" | "total" | "lines"> = {},
) =>
  s
    .call("create_receipt", {
      book,
      date,
      payee,
      total: present(lines).reduce((sum, line) => sum + (line.lineTotal ?? 0), 0),
      lines,
      ...input,
    })
    .pipe(Effect.map((result) => result.receipt));

const activity = (input: BookInput<"product_activity"> = {}) =>
  s.call("product_activity", { book, ...input });

const rowOf = (overview: Output<"product_activity">, id: string) =>
  present(overview.products.find((row) => row.id === id));

describe("product_activity", () => {
  it.effect("adds up to item_spending, spreading a receipt's tax over its lines", () =>
    Effect.gen(function* addsUpToItemSpendingSpreading() {
      const milk = yield* product("Milk");
      yield* buy(
        dayBefore(5),
        "Hofer",
        [
          { text: "Milk", productId: milk.id, lineTotal: 300 },
          { text: "Mystery", lineTotal: 100 },
        ],
        { total: 440, adjustments: [{ kind: "tax", amount: 40 }] },
      );
      const since = dayBefore(30);
      const overview = yield* activity({ since });
      const report = yield* s.call("item_spending", { book, from: since, groupBy: "product" });
      expect(overview.summary.spent).toBe(report.total);
      expect(overview.summary.spent).toBe(440);
      expect(rowOf(overview, milk.id).spent).toBe(
        present(report.groups.find((group) => group.id === milk.id)).amount,
      );
      expect(overview.summary.unassignedSpent).toBe(
        present(report.groups.find((group) => group.id === null)).amount,
      );
      const categories = yield* s.call("item_spending", {
        book,
        from: since,
        groupBy: "item_category",
      });
      expect(overview.categories.map((each) => [each.id, each.spent])).toEqual(
        categories.groups.map((each) => [each.id, each.amount]),
      );
    }),
  );

  it.effect("compares the range with the same days before it", () =>
    Effect.gen(function* comparesTheRangeWithTheSame() {
      const milk = yield* product("Milk");
      yield* buy(dayBefore(50), "Hofer", [{ text: "Milk", productId: milk.id, lineTotal: 200 }]);
      yield* buy(dayBefore(5), "Hofer", [{ text: "Milk", productId: milk.id, lineTotal: 300 }]);
      yield* buy(dayBefore(200), "Hofer", [{ text: "Milk", productId: milk.id, lineTotal: 999 }]);
      const overview = yield* activity({ since: dayBefore(30) });
      expect(overview.summary.spent).toBe(300);
      expect(overview.summary.previous).toEqual({ products: 1, spent: 200, purchases: 1 });
      const wider = yield* activity({ since: dayBefore(60) });
      expect(wider.summary.spent).toBe(500);
      expect(present(wider.summary.previous).spent).toBe(0);
      const row = rowOf(yield* activity({ since: dayBefore(10) }), milk.id);
      expect(row.spent).toBe(300);
      expect(row.totalPurchases).toBe(3);
      expect(row.rollup.lastBought).toBe(dayBefore(5));
      expect((yield* activity()).summary.previous).toBeNull();
      expect((yield* activity()).earliest).toBe(dayBefore(200));
    }),
  );

  it.effect("counts a kind once: on its own row and in its parent's rollup", () =>
    Effect.gen(function* countsAKindOnceOnIts() {
      const milk = yield* product("Milk", { unit: "l" });
      const organic = yield* product("Organic", { unit: "l", parentId: milk.id });
      const oat = yield* product("Oat", { unit: "l", parentId: milk.id });
      yield* buy(dayBefore(3), "Hofer", [
        { text: "Milk", productId: milk.id, quantity: 1, unit: "l", lineTotal: 100 },
        { text: "Organic", productId: organic.id, quantity: 1, unit: "l", lineTotal: 200 },
        { text: "Oat", productId: oat.id, quantity: 2, unit: "l", lineTotal: 500 },
      ]);
      const overview = yield* activity();
      const parent = rowOf(overview, milk.id);
      expect(parent.kinds).toBe(2);
      expect(parent.spent).toBe(100);
      expect(parent.rollup.spent).toBe(800);
      expect(parent.rollup.purchases).toBe(3);
      expect(overview.summary.spent).toBe(800);
      expect(overview.summary.products).toBe(3);
      const roots = overview.products.filter((row) => row.parentId === null);
      expect(roots.reduce((sum, row) => sum + row.rollup.spent, 0)).toBe(800);
      expect(overview.products.reduce((sum, row) => sum + row.spent, 0)).toBe(800);
      expect(parent.prices.map((each) => each.price)).toEqual([100, 200, 250]);
      expect(rowOf(overview, oat.id).prices.map((each) => each.price)).toEqual([250]);
    }),
  );

  it.effect("says how much of the total is on archived products", () =>
    Effect.gen(function* saysHowMuchOfTheTotal() {
      const old = yield* archivedProduct("Old soap");
      const milk = yield* product("Milk");
      yield* buy(dayBefore(3), "Hofer", [
        { text: "Soap", productId: old.id, lineTotal: 150 },
        { text: "Milk", productId: milk.id, lineTotal: 250 },
      ]);
      const { summary, products } = yield* activity();
      expect(summary.spent).toBe(400);
      expect(summary.archivedSpent).toBe(150);
      expect(summary.archivedProducts).toBe(1);
      expect(present(products.find((row) => row.id === old.id)).archived).toBe(true);
    }),
  );

  it.effect("reads price changes per unit, in both directions", () =>
    Effect.gen(function* readsPriceChangesAsPriceChanges() {
      const milk = yield* product("Milk", { unit: "l", size: 1, sizeUnit: "l" });
      const rice = yield* product("Rice", { unit: "kg" });
      const since = dayBefore(30);
      yield* buy(dayBefore(40), "Hofer", [
        { text: "Milk 2x", productId: milk.id, quantity: 2, lineTotal: 200 },
        { text: "Rice", productId: rice.id, quantity: 1000, unit: "g", lineTotal: 400 },
      ]);
      yield* buy(dayBefore(5), "Hofer", [
        { text: "Milk", productId: milk.id, quantity: 1, lineTotal: 150 },
        { text: "Rice", productId: rice.id, quantity: 2, unit: "kg", lineTotal: 600 },
      ]);
      const overview = yield* activity({ since });
      expect(overview.movers.dearerCount).toBe(1);
      expect(overview.movers.cheaperCount).toBe(1);
      expect(overview.movers.dearer[0]).toMatchObject({
        id: milk.id,
        before: 100,
        latest: 150,
        changePct: 50,
      });
      expect(overview.movers.cheaper[0]).toMatchObject({ id: rice.id, changePct: -25 });
      expect(rowOf(overview, milk.id).change).toMatchObject({ changePct: 50 });
    }),
  );

  it.effect("compares a price only with the same store's", () =>
    Effect.gen(function* comparesWithinOneStore() {
      const milk = yield* product("Milk");
      yield* buy(dayBefore(40), "Billa", [{ text: "Milk", productId: milk.id, lineTotal: 200 }]);
      yield* buy(dayBefore(20), "Hofer", [{ text: "Milk", productId: milk.id, lineTotal: 100 }]);
      for (const compareTo of ["previous", "average"] as const) {
        const apart = yield* activity({ since: dayBefore(30), compareTo });
        expect(rowOf(apart, milk.id).change).toBeNull();
        expect(apart.movers.cheaperCount).toBe(0);
      }
      yield* buy(dayBefore(5), "Billa", [{ text: "Milk", productId: milk.id, lineTotal: 220 }]);
      for (const compareTo of ["previous", "average"] as const) {
        const { change } = rowOf(yield* activity({ since: dayBefore(30), compareTo }), milk.id);
        expect(change).toMatchObject({ before: 200, latest: 220, changePct: 10 });
      }
    }),
  );

  it.effect(
    "never prices across units: a line that cannot be measured has no price and is counted",
    () =>
      Effect.gen(function* neverPricesAcrossUnitsALine() {
        const milk = yield* product("Milk", { unit: "l" });
        yield* buy(dayBefore(20), "Hofer", [
          { text: "Milk", productId: milk.id, quantity: 1, unit: "l", lineTotal: 100 },
        ]);
        yield* buy(dayBefore(5), "Hofer", [
          { text: "Milk bottle", productId: milk.id, quantity: 1, lineTotal: 500 },
          { text: "Milk powder", productId: milk.id, quantity: 1, unit: "kg", lineTotal: 900 },
        ]);
        const overview = yield* activity({ since: dayBefore(10), compareTo: "previous" });
        const row = rowOf(overview, milk.id);
        expect(row.prices.map((each) => each.price)).toEqual([100]);
        expect(row.unmeasured).toBe(2);
        expect(row.change).toBeNull();
        expect(overview.attention.unmeasured).toBe(1);
      }),
  );

  it.effect("leaves a kind in another unit out of its parent's prices", () =>
    Effect.gen(function* leavesAKindInAnotherUnit() {
      const milk = yield* product("Milk", { unit: "l" });
      const powder = yield* product("Powder", { unit: "kg", parentId: milk.id });
      yield* buy(dayBefore(5), "Hofer", [
        { text: "Powder", productId: powder.id, quantity: 1, unit: "kg", lineTotal: 900 },
      ]);
      const overview = yield* activity();
      expect(rowOf(overview, milk.id).prices).toEqual([]);
      expect(rowOf(overview, milk.id).rollup.spent).toBe(900);
      expect(rowOf(overview, powder.id).prices).toEqual([{ date: dayBefore(5), price: 900 }]);
    }),
  );

  it.effect("keeps a free line and a discount line out of prices and movers", () =>
    Effect.gen(function* keepsAFreeLineAndA() {
      const milk = yield* product("Milk");
      yield* buy(dayBefore(20), "Hofer", [{ text: "Milk", productId: milk.id, lineTotal: 100 }]);
      yield* buy(dayBefore(10), "Hofer", [
        { text: "Milk", productId: milk.id, lineTotal: 100 },
        { text: "Milk free", productId: milk.id, lineTotal: 0 },
      ]);
      yield* buy(dayBefore(5), "Hofer", [
        { text: "Milk", productId: milk.id, lineTotal: -40 },
        { text: "Bread", lineTotal: 100 },
      ]);
      const overview = yield* activity({ compareTo: "previous" });
      expect(rowOf(overview, milk.id).prices.map((each) => each.price)).toEqual([100, 100]);
      expect(overview.movers.dearerCount + overview.movers.cheaperCount).toBe(0);
    }),
  );

  describe("attention", () => {
    it.effect("counts unassigned lines and those a known name or alias already names", () =>
      Effect.gen(function* countsUnassignedLinesAndThoseA() {
        yield* product("Milk");
        const eggs = yield* product("Eggs");
        yield* s.call("update_product", { book, id: eggs.id, aliases: [{ text: "EIER 10ER" }] });
        const store = (yield* s.call("create_payee", { book, name: "Hofer" })).id;
        yield* s.call("update_product", {
          book,
          id: eggs.id,
          aliases: [{ text: "EIER 6ER", rejected: true }],
        });
        yield* buy(dayBefore(3), "Hofer", [
          { text: "Unknown thing", lineTotal: 100 },
          { text: "EIER 6ER", lineTotal: 100 },
        ]);
        const late = yield* buy(dayBefore(2), "Billa", [{ text: "Butter", lineTotal: 100 }]);
        yield* product("Butter");
        const receipt = yield* buy(dayBefore(1), "Hofer", [{ text: "Tofu", lineTotal: 50 }]);
        const tofu = yield* product("Tofu block");
        yield* s.call("update_product", {
          book,
          id: tofu.id,
          aliases: [{ text: "Tofu", payeeId: store }],
        });
        yield* buy(dayBefore(1), "Billa", [{ text: "Tofu", lineTotal: 50 }]);
        expect(
          present(late.lines[0]).productId,
          "Lines that came before the name or the alias.",
        ).toBeNull();
        expect(present(receipt.lines[0]).productId).toBeNull();
        const { attention, products, summary } = yield* activity();
        expect(products.find(({ id }) => id === eggs.id)).toMatchObject({
          aliases: ["eier 10er"],
          rejectedAliases: 1,
        });
        expect(attention.unassigned).toBe(5);
        expect(
          attention.named,
          "Butter by name and Tofu at Hofer; not the rejected text, and not Tofu at another store.",
        ).toBe(2);
        expect(summary.unassignedSpent).toBe(400);
      }),
    );

    it.effect(
      "finds products with lines but no item category, ignoring archived and unbought",
      () =>
        Effect.gen(function* findsProductsWithLinesButNo() {
          const dairy = yield* s.call("create_item_category", { book, name: "Dairy" });
          const milk = yield* product("Milk", { itemCategoryId: dairy.id });
          const kind = yield* product("Oat milk", { parentId: milk.id });
          const bare = yield* product("Bare");
          yield* product("Never bought");
          const gone = yield* archivedProduct("Gone");
          yield* buy(dayBefore(3), "Hofer", [
            { text: "a", productId: kind.id, lineTotal: 1 },
            { text: "b", productId: bare.id, lineTotal: 1 },
            { text: "c", productId: gone.id, lineTotal: 1 },
          ]);
          const overview = yield* activity();
          expect(overview.attention.uncategorized).toBe(1);
          expect(rowOf(overview, kind.id).itemCategoryId).toBe(dairy.id);
        }),
    );

    it.effect("calls products duplicates only on the same name or an alias naming both", () =>
      Effect.gen(function* callsProductsDuplicatesOnlyOnThe() {
        const a = yield* product("Whole Milk");
        const b = yield* product("whole-milk");
        const near = yield* product("Whole Milk Organic");
        const parent = yield* product("Tea");
        yield* product("TEA", { parentId: parent.id });
        yield* archivedProduct("Whole milk");
        const x = yield* product("Soap bar");
        const y = yield* product("Hand soap");
        yield* s.call("update_product", { book, id: x.id, aliases: [{ text: "SEIFE" }] });
        yield* s.call("update_product", { book, id: y.id, aliases: [{ text: "seife" }] });
        const overview = yield* activity();
        expect(rowOf(overview, a.id).duplicates).toEqual([b.id]);
        expect(rowOf(overview, near.id).duplicates).toEqual([]);
        expect(rowOf(overview, parent.id).duplicates).toEqual([]);
        expect(rowOf(overview, x.id).duplicates).toEqual([y.id]);
        expect(overview.attention.duplicates).toBe(4);
      }),
    );
  });

  it.effect("gives twelve months, the current one last", () =>
    Effect.gen(function* givesTwelveMonthsTheCurrentOne() {
      const milk = yield* product("Milk");
      yield* buy(today(), "Hofer", [
        { text: "Milk", productId: milk.id, lineTotal: 300 },
        { text: "Mystery", lineTotal: 100 },
      ]);
      const { months } = yield* activity();
      expect(months).toHaveLength(12);
      expect(months.at(-1)).toMatchObject({
        month: today().slice(0, 7),
        products: 1,
        spent: 400,
        purchases: 2,
        unassigned: 1,
      });
    }),
  );
});

describe("a product's figures", () => {
  it.effect("totals a product with its kinds, in its unit, with what each kind took", () =>
    Effect.gen(function* totalsAProductWithItsKinds() {
      const milk = yield* product("Milk", { unit: "l", size: 1, sizeUnit: "l" });
      const oat = yield* product("Oat", { unit: "l", parentId: milk.id });
      yield* buy(dayBefore(30), "Hofer", [
        { text: "Milk", productId: milk.id, quantity: 2, lineTotal: 200 },
        { text: "Bread", lineTotal: 100 },
      ]);
      yield* buy(dayBefore(20), "Hofer", [
        { text: "Oat", productId: oat.id, quantity: 500, unit: "ml", lineTotal: 150 },
      ]);
      yield* buy(dayBefore(10), "Billa", [
        { text: "Milk", productId: milk.id, quantity: 1, unit: "kg", lineTotal: 90 },
      ]);
      const { summary, kinds } = yield* s.call("get_product", { book, id: milk.id });
      expect(summary.spent).toBe(440);
      expect(summary.purchases).toBe(3);
      expect(summary.quantity).toBe(2.5);
      expect(summary.unmeasured).toBe(1);
      expect(summary.firstBought).toBe(dayBefore(30));
      expect(summary.lastBought).toBe(dayBefore(10));
      expect(summary.intervalDays).toBe(10);
      const [kind] = kinds;
      expect(kind?.lastPrice).not.toBeNull();
      expect(kinds).toEqual([
        {
          ...oat,
          purchaseCount: 1,
          lastPrice: kind?.lastPrice,
          spent: 150,
          purchases: 1,
          lastBought: dayBefore(20),
        },
      ]);
      const { summary: oats } = yield* s.call("get_product", { book, id: oat.id });
      expect(oats.spent).toBe(150);
      expect(oats.intervalDays).toBeNull();
    }),
  );

  it.effect("agrees with product_activity on what the product took of a receipt with tax", () =>
    Effect.gen(function* agreesWithProductActivityOnWhat() {
      const milk = yield* product("Milk");
      yield* buy(
        dayBefore(5),
        "Hofer",
        [
          { text: "Milk", productId: milk.id, lineTotal: 300 },
          { text: "Bread", lineTotal: 100 },
        ],
        { total: 440, adjustments: [{ kind: "tax", amount: 40 }] },
      );
      const { summary } = yield* s.call("get_product", { book, id: milk.id });
      expect(summary.spent).toBe(rowOf(yield* activity(), milk.id).rollup.spent);
      expect(summary.spent).toBe(330);
    }),
  );

  it.effect(
    "needs three days bought for an interval, and has none for a product never bought",
    () =>
      Effect.gen(function* needsThreeDaysBoughtForAn() {
        const milk = yield* product("Milk");
        expect(yield* s.call("get_product", { book, id: milk.id })).toMatchObject({
          summary: {
            spent: 0,
            purchases: 0,
            firstBought: null,
            lastBought: null,
            intervalDays: null,
            quantity: 0,
          },
          kinds: [],
          stores: [],
          history: [],
        });
        yield* buy(dayBefore(9), "Hofer", [{ text: "m", productId: milk.id, lineTotal: 1 }]);
        yield* buy(dayBefore(9), "Billa", [{ text: "m", productId: milk.id, lineTotal: 1 }]);
        yield* buy(dayBefore(3), "Hofer", [{ text: "m", productId: milk.id, lineTotal: 1 }]);
        expect(
          (yield* s.call("get_product", { book, id: milk.id })).summary.intervalDays,
        ).toBeNull();
      }),
  );
});

describe("delete_products", () => {
  it.effect("leaves its lines unassigned, drops its aliases, lifts its kinds, and undoes", () =>
    Effect.gen(function* leavesItsLinesUnassignedDropsIts() {
      const top = yield* product("Dairy things");
      const milk = yield* product("Milk", { parentId: top.id });
      const oat = yield* product("Oat", { parentId: milk.id });
      yield* s.call("update_product", { book, id: milk.id, aliases: [{ text: "MILCH" }] });
      yield* buy(dayBefore(2), "Hofer", [{ text: "MILCH", lineTotal: 120 }]);
      const before = yield* activity();
      expect(rowOf(before, milk.id).totalPurchases).toBe(1);
      yield* s.call("delete_products", { book, ids: [milk.id] });
      const after = yield* activity();
      expect(after.attention.unassigned).toBe(1);
      expect(after.summary.spent).toBe(120);
      expect(rowOf(after, oat.id).parentId).toBe(top.id);
      expect(yield* s.call("suggest_products", { book, text: "MILCH" })).toEqual([]);
      yield* s.call("undo", { book });
      const restored = yield* activity();
      expect(rowOf(restored, milk.id).totalPurchases).toBe(1);
      expect(restored.attention.unassigned).toBe(0);
      expect(rowOf(restored, oat.id).parentId).toBe(milk.id);
      expect(
        (yield* s.call("get_product", { book, id: milk.id })).aliases.map(({ text }) => text),
      ).toEqual(["MILCH"]);
    }),
  );
});
