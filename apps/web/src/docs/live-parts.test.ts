import { assert, describe, it } from "@effect/vitest";
import {
  account,
  bankLink,
  book,
  budgetCell,
  budgetMonth,
  budgetView,
  category,
  categoryGroup,
} from "#testing/fixtures";
import { bookChange, NO_BOOK_CHANGES } from "./book-draft.ts";
import { setupSteps } from "./setup-progress.ts";
import { offeredCategories, pickedCategories } from "./starter-categories.ts";

const done = (facts: Parameters<typeof setupSteps>[0]) =>
  setupSteps(facts).flatMap((step) => (step.done ? [step.id] : []));

describe("bookChange", () => {
  it("is nothing until an answer differs from the book", () => {
    assert.isNull(bookChange(book.settings, NO_BOOK_CHANGES));
    assert.isNull(
      bookChange(book.settings, { ...NO_BOOK_CHANGES, name: " My Budget ", currency: "usd" }),
    );
  });

  it("keeps the answers that were not touched", () => {
    assert.deepStrictEqual(bookChange(book.settings, { ...NO_BOOK_CHANGES, currency: " eur" }), {
      name: "My Budget",
      currency: "EUR",
      budgetType: "envelope",
    });
  });

  it("refuses an empty name or currency", () => {
    assert.isNull(bookChange(book.settings, { ...NO_BOOK_CHANGES, name: "  " }));
    assert.isNull(bookChange(book.settings, { ...NO_BOOK_CHANGES, currency: "", name: "Home" }));
  });
});

describe("offeredCategories", () => {
  it("leaves out what the book has, in any group and any case", () => {
    const offered = offeredCategories([
      categoryGroup("usual", [category("food", "usual", null, "groceries")]),
    ]);
    const names = offered.flatMap((pick) => pick.names);
    assert.notInclude(names, "Groceries");
    assert.include(names, "Eating out");
  });

  it("adds to a group of the same name instead of making a second", () => {
    const offered = offeredCategories([categoryGroup("home", [])]);
    assert.deepStrictEqual(
      offered.map(({ group, groupId }) => [group, groupId]),
      [
        ["Home", "home"],
        ["Every day", null],
        ["Now and then", null],
      ],
    );
  });

  it("drops the groups that nobody picked from", () => {
    assert.deepStrictEqual(pickedCategories(offeredCategories([]), ["Travel", "Gifts"]), [
      { group: "Now and then", groupId: null, names: ["Gifts", "Travel"] },
    ]);
  });
});

describe("setupSteps", () => {
  it("has nothing done in an empty book", () => {
    assert.deepStrictEqual(
      done({
        accounts: [],
        bank: { links: [] },
        budget: budgetView([], [budgetMonth("2026-11", { categories: [budgetCell("food")] })]),
      }),
      [],
    );
  });

  it("is done by what the book holds", () => {
    assert.deepStrictEqual(
      done({
        accounts: [account("checking")],
        bank: { links: [bankLink("checking")] },
        budget: budgetView(
          [],
          [budgetMonth("2026-11", { categories: [budgetCell("food", { budgeted: 100 })] })],
        ),
      }),
      ["accounts", "budget", "bank"],
    );
  });
});
