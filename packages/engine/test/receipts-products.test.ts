import "./purchases-on.ts";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Overrides, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let food: string;

let general: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    const groups = yield* s.call("list_categories", { book });
    food = present(present(groups[0]).categories.find((c) => c.name === "Food")).id;
    general = present(present(groups[0]).categories.find((c) => c.name === "General")).id;
  }),
);

const product = (name: string, input: Partial<BookInput<"create_product">> = {}) =>
  s.call("create_product", { book, name, ...input });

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
      total: lines.reduce(
        (sum, line) =>
          sum + (line.lineTotal ?? Math.round((line.quantity ?? 1) * (line.unitPrice ?? 0))),
        0,
      ),
      lines,
      ...input,
    })
    .pipe(Effect.map((result) => result.receipt));

describe("item categories", () => {
  it.effect("nest, move, inherit their budget category and re-parent on delete", () =>
    Effect.gen(function* nestMoveInheritTheirBudgetCategory() {
      const groceries = yield* s.call("create_item_category", {
        book,
        name: "Groceries",
        budgetCategoryId: food,
      });

      const dairy = yield* s.call("create_item_category", {
        book,
        name: "Dairy",
        parentId: groceries.id,
      });

      const cheese = yield* s.call("create_item_category", {
        book,
        name: "Cheese",
        parentId: dairy.id,
      });

      const produce = yield* s.call("create_item_category", {
        book,
        name: "Produce",
        parentId: groceries.id,
        before: dairy.id,
      });

      const cleaning = yield* s.call("create_item_category", {
        book,
        name: "Cleaning",
        budgetCategoryId: general,
      });
      let tree = yield* s.call("list_item_categories", { book });
      expect(tree.map((each) => [each.name, each.depth, each.effectiveBudgetCategoryId])).toEqual([
        ["Groceries", 0, food],
        ["Produce", 1, food],
        ["Dairy", 1, food],
        ["Cheese", 2, food],
        ["Cleaning", 0, general],
      ]);
      expect(
        (yield* s.fails("move_item_category", { book, id: groceries.id, parentId: cheese.id }))
          ._tag,
      ).toBe("InvalidRequest");
      tree = yield* s.call("move_item_category", { book, id: dairy.id, parentId: cleaning.id });
      expect(present(tree.find((each) => each.id === cheese.id)).effectiveBudgetCategoryId).toBe(
        general,
      );
      const brie = yield* product("Brie", { itemCategoryId: dairy.id });
      yield* s.call("delete_item_category", { book, id: dairy.id });
      tree = yield* s.call("list_item_categories", { book });
      expect(tree.map((each) => [each.name, each.parentId])).toEqual([
        ["Groceries", null],
        ["Produce", groceries.id],
        ["Cleaning", null],
        ["Cheese", cleaning.id],
      ]);
      expect((yield* s.call("get_product", { book, id: brie.id })).itemCategoryId).toBe(
        cleaning.id,
      );
      expect(produce.parentId).toBe(groceries.id);
      const updated = yield* s.call("update_item_category", {
        book,
        id: cleaning.id,
        budgetCategoryId: null,
        hidden: true,
      });
      expect(updated).toMatchObject({ hidden: true, effectiveBudgetCategoryId: null });
    }),
  );

  it.effect("lose a deleted budget category, or follow its transfer", () =>
    Effect.gen(function* loseADeletedBudgetCategoryOr() {
      const snacks = yield* s.call("create_item_category", {
        book,
        name: "Snacks",
        budgetCategoryId: general,
      });
      yield* s.call("delete_category", { book, id: general, transferCategory: food });
      expect(present((yield* s.call("list_item_categories", { book }))[0]).budgetCategoryId).toBe(
        food,
      );
      const bills = present(
        present((yield* s.call("list_categories", { book }))[0]).categories.find(
          (c) => c.name === "Bills",
        ),
      ).id;
      yield* s.call("update_item_category", { book, id: snacks.id, budgetCategoryId: bills });
      yield* s.call("delete_category", { book, id: bills });
      expect(
        present((yield* s.call("list_item_categories", { book }))[0]).budgetCategoryId,
      ).toBeNull();
    }),
  );
});

describe("aliases", () => {
  it.effect("fill a line's product from an exact alias, store first, and rejected ones never", () =>
    Effect.gen(function* fillALineSProductFrom() {
      const milk = yield* product("Milk");
      const oat = yield* product("Oat milk");
      const store = yield* s.call("create_payee", { book, name: "Grocer" });
      yield* s.call("update_product", { book, id: milk.id, aliases: [{ text: "MILK 1L" }] });
      yield* s.call("update_product", {
        book,
        id: oat.id,
        aliases: [{ text: "milk  1l", payeeId: store.id, packSize: 2 }],
      });
      let receipt = yield* buy("2026-10-01", "Grocer", [{ text: " Milk 1L ", lineTotal: 100 }]);
      expect(receipt.lines[0]).toMatchObject({
        productId: oat.id,
        product: "Oat milk",
        packSize: 2,
        text: " Milk 1L ",
      });
      receipt = yield* buy("2026-10-01", "Elsewhere", [{ text: "MILK 1L", lineTotal: 100 }]);
      expect(present(receipt.lines[0]).productId).toBe(milk.id);
      yield* s.call("update_product", {
        book,
        id: oat.id,
        aliases: [{ text: "MILK 1L", payeeId: store.id, rejected: true }],
      });
      receipt = yield* buy("2026-10-02", "Grocer", [{ text: "MILK 1L", lineTotal: 100 }]);
      expect(present(receipt.lines[0]).productId).toBe(milk.id);
      const suggestions = yield* s.call("suggest_products", {
        book,
        text: "MILK 1L",
        payeeId: store.id,
      });
      expect(suggestions.map((each) => each.productId)).not.toContain(oat.id);
      expect((yield* s.call("get_product", { book, id: oat.id })).aliases).toEqual([
        expect.objectContaining({ payee: "Grocer", key: "milk 1l", packSize: 2, rejected: true }),
      ]);
      receipt = yield* buy("2026-10-02", "Grocer", [
        { text: "MILK 1L", lineTotal: 100, productId: null },
      ]);
      expect(present(receipt.lines[0]).productId).toBeNull();
    }),
  );

  it.effect("match by code and stay out when two products share a text", () =>
    Effect.gen(function* matchByCodeAndStayOut() {
      const a = yield* product("A");
      const b = yield* product("B");
      yield* s.call("update_product", {
        book,
        id: a.id,
        aliases: [{ text: "THING", code: "4011" }],
      });
      yield* s.call("update_product", { book, id: b.id, aliases: [{ text: "THING" }] });
      let receipt = yield* buy("2026-10-01", "Grocer", [
        { text: "something else", code: "4011", lineTotal: 1 },
      ]);
      expect(present(receipt.lines[0]).productId).toBe(a.id);
      receipt = yield* buy("2026-10-01", "Grocer", [{ text: "THING", lineTotal: 1 }]);
      expect(present(receipt.lines[0]).productId).toBeNull();
    }),
  );
});

const bought = (text: string) => ({ text, lineTotal: 600 });

const on = (line: string | undefined, input = {}) => ({ book, line: present(line), ...input });

describe("assigning products", () => {
  it.effect("remembers a store alias and applies it to similar lines", () =>
    Effect.gen(function* remembersAStoreAliasAndApplies() {
      const milk = yield* product("Milk");
      const first = yield* buy("2026-10-01", "Grocer", [{ text: "MLK", lineTotal: 100 }]);
      const second = yield* buy("2026-10-02", "Grocer", [{ text: "mlk", lineTotal: 110 }]);
      yield* buy("2026-10-02", "Other", [{ text: "MLK", lineTotal: 120 }]);
      let unassigned = yield* s.call("list_unassigned_lines", { book });
      expect(unassigned.total).toBe(3);
      const result = yield* s.call("assign_line_product", {
        book,
        line: present(first.lines[0]).id,
        productId: milk.id,
        remember: true,
        applyToSimilar: true,
      });
      expect(result.aliases).toMatchObject([{ productId: milk.id, payee: "Grocer", text: "MLK" }]);
      expect(result.updatedLines).toEqual([present(second.lines[0]).id]);
      expect(present(result.receipt.lines[0]).productId).toBe(milk.id);
      unassigned = yield* s.call("list_unassigned_lines", { book });
      expect(unassigned.lines.map((line) => line.payee)).toEqual(["Other"]);
      const later = yield* buy("2026-10-05", "Grocer", [{ text: "MLK", lineTotal: 100 }]);
      expect(present(later.lines[0]).productId).toBe(milk.id);
    }),
  );

  it.effect("a remembered product that is corrected is the only one remembered", () =>
    Effect.gen(function* aRememberedProductThatIsCorrected() {
      const oat = yield* product("Oat");
      const soy = yield* product("Soy");
      const first = yield* buy("2026-10-01", "Grocer", [bought("BIO DRINK")]);
      for (const { id } of [oat, soy]) {
        yield* s.call("assign_line_product", {
          book,
          line: present(first.lines[0]).id,
          productId: id,
          remember: true,
        });
      }
      const next = yield* buy("2026-10-02", "Grocer", [bought("BIO DRINK")]);
      expect(present(next.lines[0]).productId).toBe(soy.id);
    }),
  );

  it.effect("remembers the pack size, given before or after the product", () =>
    Effect.gen(function* remembersThePackSizeGivenBefore() {
      const eggs = yield* product("Eggs");
      const cola = yield* product("Cola");
      const first = yield* buy("2026-10-01", "Grocer", [
        { ...bought("EGGS"), packSize: 6 },
        bought("COLA"),
      ]);
      const earlier = yield* buy("2026-10-01", "Grocer", [bought("EGGS")]);
      const assign = (id: string, productId: string) =>
        s.call("assign_line_product", {
          book,
          line: id,
          productId,
          remember: true,
          applyToSimilar: true,
        });
      yield* assign(present(first.lines[0]).id, eggs.id);
      yield* assign(present(first.lines[1]).id, cola.id);
      yield* s.call("update_receipt", {
        book,
        id: first.id,
        lines: [{ id: present(first.lines[1]).id, packSize: 6 }],
      });
      const similar = yield* s.call("get_receipt", { book, id: earlier.id });
      expect(present(similar.lines[0]).packSize, "the line like it").toBe(6);
      const next = yield* buy("2026-10-02", "Grocer", [bought("EGGS"), bought("COLA")]);
      expect(next.lines.map(({ packSize }) => packSize)).toEqual([6, 6]);
    }),
  );

  it.effect("remembers what a text is not, at that store, and takes it off the line", () =>
    Effect.gen(function* remembersWhatATextIsNot() {
      const milk = yield* product("Milk");
      const oat = yield* product("Oat");
      const sold = [{ text: "MILK", lineTotal: 100, productId: milk.id }];
      const line = present((yield* buy("2026-10-01", "Grocer", sold)).lines[0]).id;
      const assign = (input: Omit<BookInput<"assign_line_product">, "line">) =>
        s.call("assign_line_product", { book, line, ...input });
      const result = yield* assign({ notProductId: milk.id });
      expect(result.aliases).toMatchObject([
        { productId: milk.id, payee: "Grocer", text: "MILK", rejected: true },
      ]);
      expect(present(result.receipt.lines[0]).productId).toBeNull();
      const suggested = (payeeId: string | null) =>
        s
          .call("suggest_products", { book, text: "MILK", ...(payeeId !== null && { payeeId }) })
          .pipe(Effect.map((each) => each.map(({ product: name }) => name)));
      expect(yield* suggested(result.receipt.payeeId)).toEqual([]);
      expect(yield* suggested(null), "anywhere else it may be").toEqual(["Milk"]);
      const fixed = yield* assign({ productId: oat.id, notProductId: milk.id, remember: true });
      expect(present(fixed.receipt.lines[0]).productId).toBe(oat.id);
      expect(fixed.aliases.map(({ product: name, rejected }) => [name, rejected])).toEqual([
        ["Milk", true],
        ["Oat", false],
      ]);
      const kept = yield* assign({ notProductId: milk.id });
      expect(present(kept.receipt.lines[0]).productId, "another product stays").toBe(oat.id);
      yield* s.fails("assign_line_product", {
        book,
        line,
        productId: oat.id,
        notProductId: oat.id,
      });
    }),
  );

  it.effect("remembers the product a line has, and refuses a call that says nothing", () =>
    Effect.gen(function* remembersWhatItHas() {
      const milk = yield* product("Milk");
      const { lines } = yield* buy("2026-10-01", "Grocer", [
        { text: "MILK", lineTotal: 100, productId: milk.id },
        { text: "BREAD", lineTotal: 200 },
      ]);
      const [known, unknown] = lines.map(({ id }) => id);
      const { aliases } = yield* s.call("assign_line_product", on(known, { remember: true }));
      expect(aliases).toMatchObject([{ productId: milk.id, text: "MILK", rejected: false }]);
      for (const input of [
        on(known),
        on(known, { remember: false }),
        on(unknown, { remember: true }),
      ]) {
        expect((yield* s.fails("assign_line_product", input))._tag).toBe("InvalidRequest");
      }
    }),
  );

  it.effect("suggests by alias, then by words in names and alias texts", () =>
    Effect.gen(function* suggestsByAliasThenByWords() {
      const organic = yield* product("Organic Whole Milk");
      yield* product("Whole Wheat Bread");
      yield* product("Dish soap");
      yield* s.call("update_product", { book, id: organic.id, aliases: [{ text: "ORG WH MLK" }] });
      const byWords = yield* s.call("suggest_products", { book, text: "WHOLE MILK ORGANIC 1L" });
      expect(byWords[0]).toMatchObject({ productId: organic.id, reason: "name" });
      expect(byWords.map((each) => each.product)).not.toContain("Dish soap");
      const byAlias = yield* s.call("suggest_products", { book, text: "org wh mlk" });
      expect(byAlias[0]).toMatchObject({ productId: organic.id, score: 1, reason: "alias" });
      const lines = yield* buy("2026-10-01", "Grocer", [{ text: "WHOLE MILK", lineTotal: 1 }]);
      expect(present(lines.lines[0]).productId).toBeNull();
    }),
  );
});

describe("products", () => {
  it.effect("list with filters and last price, merge and delete", () =>
    Effect.gen(function* listWithFiltersAndLastPrice() {
      const dairy = yield* s.call("create_item_category", { book, name: "Dairy" });
      const milk = yield* product("Milk", { itemCategoryId: dairy.id, unit: "l" });
      const oat = yield* product("Oat milk 1L", {
        parentId: milk.id,
        unit: "l",
        size: 1,
        sizeUnit: "l",
      });
      const dup = yield* product("Oat Milk", { unit: "l" });
      yield* s.call("update_product", { book, id: dup.id, aliases: [{ text: "OATLY" }] });
      yield* buy("2026-10-01", "Grocer", [
        { text: "OAT", lineTotal: 200, quantity: 2, productId: oat.id },
      ]);
      yield* buy("2026-10-03", "Baker", [{ text: "OATLY", lineTotal: 150 }]);
      let list = yield* s.call("list_products", { book, itemCategoryId: dairy.id });
      expect(list.products.map((each) => each.name)).toEqual(["Milk", "Oat milk 1L"]);
      expect(list.products[1]).toMatchObject({
        effectiveItemCategoryId: dairy.id,
        purchaseCount: 1,
        lastPrice: { payee: "Grocer", lineTotal: 200, pricePerBase: 100 },
      });
      list = yield* s.call("list_products", { book, query: "oatly" });
      expect(list.products.map((each) => each.name)).toEqual(["Oat Milk"]);
      list = yield* s.call("list_products", {
        book,
        payeeId: present((yield* s.call("list_payees", { book })).find((p) => p.name === "Grocer"))
          .id,
      });
      expect(list.products.map((each) => each.name)).toEqual(["Oat milk 1L"]);
      const merged = yield* s.call("merge_products", { book, target: oat.id, merge: [dup.id] });
      expect(merged.purchaseCount).toBe(2);
      const read = yield* s.call("get_product", { book, id: oat.id });
      expect(read.aliases.map((alias) => alias.text)).toEqual(["OATLY"]);
      expect(
        (yield* s.fails("merge_products", { book, target: oat.id, merge: [milk.id] }))._tag,
      ).toBe("InvalidRequest");
      yield* s.call("delete_products", { book, ids: [milk.id] });
      expect((yield* s.call("get_product", { book, id: oat.id })).parentId).toBeNull();
      expect((yield* s.fails("create_product", { book, name: "X", size: 1 }))._tag).toBe(
        "InvalidRequest",
      );
    }),
  );
});

describe("one write on several products or aliases", () => {
  const all = Effect.fnUntraced(function* all() {
    return (yield* s.call("list_products", { book, archived: true })).products;
  });

  it.effect("changes them in one undo step, and none when one of them cannot", () =>
    Effect.gen(function* changesThemInOneStep() {
      const drinks = yield* s.call("create_item_category", { book, name: "Drinks" });
      const top = yield* product("Dairy things");
      const milk = yield* product("Milk");
      const oat = yield* product("Oat", { parentId: milk.id });
      const before = yield* all();
      const changed = yield* s.call("update_products", {
        book,
        ids: [oat.id, milk.id, oat.id],
        itemCategoryId: drinks.id,
        parentId: top.id,
        archived: true,
      });
      const change = { itemCategoryId: drinks.id, parentId: top.id, archived: true };
      expect(changed).toMatchObject([
        { id: oat.id, ...change },
        { id: milk.id, ...change },
      ]);
      yield* s.call("undo", { book });
      expect(yield* all()).toEqual(before);
      for (const wrong of [
        { ids: [top.id, milk.id], parentId: oat.id },
        { ids: [oat.id, "gone"], archived: true },
        { ids: [oat.id], itemCategoryId: "gone" },
      ]) {
        yield* s.fails("update_products", { book, ...wrong });
        expect(yield* all()).toEqual(before);
      }
    }),
  );

  it.effect("deletes them in one undo step, and none when one is unknown", () =>
    Effect.gen(function* deletesThemInOneStep() {
      const top = yield* product("Dairy things");
      const milk = yield* product("Milk", { parentId: top.id });
      const oat = yield* product("Oat", { parentId: milk.id });
      const barista = yield* product("Barista", { parentId: oat.id });
      const before = yield* all();
      yield* s.fails("delete_products", { book, ids: [milk.id, "gone"] });
      expect(yield* all()).toEqual(before);
      const { deleted } = yield* s.call("delete_products", { book, ids: [milk.id, oat.id] });
      expect(deleted).toEqual([milk.id, oat.id]);
      expect((yield* all()).map(({ id, parentId }) => [id, parentId])).toEqual([
        [barista.id, top.id],
        [top.id, null],
      ]);
      yield* s.call("undo", { book });
      expect(yield* all()).toEqual(before);
    }),
  );

  it.effect("adds and deletes a product's aliases with its fields, and only its own", () =>
    Effect.gen(function* changesAliases() {
      const milk = yield* product("Milk");
      const oat = yield* product("Oat");
      const change = (id: string, input: Omit<BookInput<"update_product">, "id">) =>
        s.call("update_product", { book, id, ...input });
      const first = yield* change(milk.id, { aliases: [{ text: "MILCH" }, { text: "MLK" }] });
      const foreign = present((yield* change(oat.id, { aliases: [{ text: "HAFER" }] })).aliases[0]);
      const gone = present(first.aliases.find(({ text }) => text === "MLK")).id;
      const next = yield* change(milk.id, {
        notes: "the white one",
        aliases: [
          { text: "milch", rejected: true },
          { text: "VOLLMILCH", code: "77" },
        ],
        removeAliases: [gone],
      });
      expect(next).toMatchObject({
        notes: "the white one",
        aliases: [
          { text: "milch", rejected: true },
          { text: "VOLLMILCH", code: "77", rejected: false },
        ],
      });
      yield* s.fails("update_product", {
        book,
        id: milk.id,
        notes: null,
        removeAliases: [foreign.id],
      });
      const { notes, aliases } = yield* s.call("get_product", { book, id: milk.id });
      expect({ notes, aliases }).toEqual({ notes: next.notes, aliases: next.aliases });
      yield* s.call("undo", { book });
      expect((yield* s.call("get_product", { book, id: milk.id })).aliases).toEqual(first.aliases);
    }),
  );
});

describe("prices", () => {
  it.effect("normalise across units and sizes, with children", () =>
    Effect.gen(function* normaliseAcrossUnitsAndSizesWith() {
      const milk = yield* product("Milk", { unit: "l" });
      const bottle = yield* product("Milk 500ml", {
        parentId: milk.id,
        unit: "l",
        size: 500,
        sizeUnit: "ml",
      });

      const jug = yield* product("Milk 1 gallon-ish", {
        parentId: milk.id,
        unit: "l",
        size: 128,
        sizeUnit: "fl_oz",
      });
      yield* buy("2026-09-01", "Grocer", [
        { text: "MILK 0.5", quantity: 2, unitPrice: 75, productId: bottle.id },
      ]);
      yield* buy("2026-09-05", "Grocer", [
        { text: "MILK LOOSE", quantity: 1500, unit: "ml", lineTotal: 300, productId: milk.id },
      ]);
      yield* buy("2026-09-09", "Grocer", [{ text: "MILK JUG", lineTotal: 757, productId: jug.id }]);
      yield* buy("2026-09-10", "Grocer", [
        { text: "MILK KG?", quantity: 1, unit: "kg", lineTotal: 100, productId: milk.id },
      ]);
      const { history, stores } = yield* s.call("get_product", { book, id: milk.id });
      expect(history.map((each) => [each.date, each.product, each.pricePerBase])).toEqual([
        ["2026-09-01", "Milk 500ml", 150],
        ["2026-09-05", "Milk", 200],
        ["2026-09-09", "Milk 1 gallon-ish", 199.9782],
        ["2026-09-10", "Milk", null],
      ]);
      const ranged = yield* s.call("get_product", {
        book,
        id: milk.id,
        from: "2026-09-05",
        to: "2026-09-09",
      });
      expect(ranged.history).toEqual(history.slice(1, 3));
      const latest = yield* s.call("get_product", { book, id: milk.id, limit: 2 });
      expect(latest.history, "the latest, still oldest first").toEqual(history.slice(2));
      expect(ranged, "only the history is narrowed").toMatchObject({
        stores,
        summary: { purchases: 4 },
      });
      expect(stores).toEqual([
        expect.objectContaining({
          payee: "Grocer",
          latest: 199.9782,
          purchases: 3,
          latestDate: "2026-09-09",
        }),
      ]);
    }),
  );

  it.effect("find price changes against the previous purchase or the average before", () =>
    Effect.gen(function* findPriceChangesAgainstThePrevious() {
      const eggs = yield* product("Eggs", { unit: "piece" });
      const rice = yield* product("Rice", { unit: "kg" });
      yield* buy("2026-08-01", "Grocer", [
        {
          text: "EGGS 6",
          quantity: 1,
          unit: "pack",
          packSize: 6,
          lineTotal: 180,
          productId: eggs.id,
        },
      ]);
      yield* buy("2026-08-15", "Grocer", [
        {
          text: "EGGS 12",
          quantity: 1,
          unit: "pack",
          packSize: 12,
          lineTotal: 300,
          productId: eggs.id,
        },
      ]);
      yield* buy("2026-10-01", "Grocer", [
        {
          text: "EGGS 6",
          quantity: 1,
          unit: "pack",
          packSize: 6,
          lineTotal: 210,
          productId: eggs.id,
        },
      ]);
      yield* buy("2026-10-02", "Grocer", [
        { text: "RICE", quantity: 1, unit: "kg", lineTotal: 200, productId: rice.id },
      ]);
      yield* buy("2026-10-03", "Baker", [
        { text: "RICE", quantity: 2, unit: "kg", lineTotal: 402, productId: rice.id },
      ]);
      const changes = Effect.fnUntraced(function* changes(input: BookInput<"product_activity">) {
        const { products } = yield* s.call("product_activity", { book, ...input });
        return products.flatMap(({ name, change }) =>
          change === null ? [] : [[name, change.before, change.changePct]],
        );
      });
      const october = { since: "2026-10-01", until: "2026-10-31" };
      expect(
        yield* changes({ ...october, compareTo: "previous" }),
        "rice moved by half a percent, which is no change",
      ).toEqual([["Eggs", 25, 40]]);
      expect(
        yield* changes({ since: "2026-09-15", until: "2026-10-31", compareTo: "average" }),
        "The window before the range is as long as the range: 2026-07-30 to 2026-09-14.",
      ).toEqual([["Eggs", 27.5, 27.27]]);
      expect(
        yield* changes({ since: "2026-08-01", until: "2026-08-31", compareTo: "previous" }),
        "what came after the range does not count",
      ).toEqual([["Eggs", 30, -16.67]]);
    }),
  );
});

describe("item spending", () => {
  it.effect("allocates adjustments so groups add up to what was paid", () =>
    Effect.gen(function* allocatesAdjustmentsSoGroupsAddUp() {
      const produce = yield* s.call("create_item_category", { book, name: "Produce" });
      const cleaning = yield* s.call("create_item_category", { book, name: "Cleaning" });
      const apples = yield* product("Apples", { itemCategoryId: produce.id });
      yield* s.call("create_receipt", {
        book,
        date: "2026-10-01",
        payee: "Grocer",
        total: 1000,
        lines: [
          { text: "Apples", lineTotal: 333, productId: apples.id },
          { text: "Pears", lineTotal: 333, itemCategoryId: produce.id },
          { text: "Soap", lineTotal: 334, itemCategoryId: cleaning.id },
        ],
        adjustments: [
          { kind: "tax", amount: 80 },
          { kind: "coupon", amount: -80 },
        ],
      });
      yield* s.call("create_receipt", {
        book,
        date: "2026-10-02",
        payee: "Baker",
        total: 1001,
        lines: [
          { text: "Rolls", lineTotal: 500, itemCategoryId: produce.id },
          { text: "Mystery", lineTotal: 400 },
        ],
        adjustments: [{ kind: "tax", amount: 101 }],
      });
      const byCategory = yield* s.call("item_spending", { book, groupBy: "item_category" });
      expect(byCategory.total).toBe(2001);
      expect(byCategory.groups.map((each) => [each.name, each.amount, each.lines])).toEqual([
        ["Produce", 1222, 3],
        ["No item category", 445, 1],
        ["Cleaning", 334, 1],
      ]);
      const raw = yield* s.call("item_spending", { book, groupBy: "store", allocate: false });
      expect(raw.groups.map((each) => [each.name, each.amount])).toEqual([
        ["Grocer", 1000],
        ["Baker", 900],
      ]);

      const products = yield* s.call("item_spending", {
        book,
        groupBy: "product",
        from: "2026-10-01",
        to: "2026-10-01",
      });
      expect(products.groups.map((each) => each.name)).toEqual(["No product", "Apples"]);
      const filtered = yield* s.call("item_spending", {
        book,
        groupBy: "store",
        itemCategoryId: produce.id,
      });
      expect(filtered.total).toBe(1222);
    }),
  );
});
