import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { AmountInput, AmountInputEvents } from "#books/components/AmountInput";
import { OpenBook } from "#books/components/OpenBook";
import { RowDragFact, TrackRowDrag } from "#categories/services/TrackRowDrag";
import {
  book,
  budgetCell,
  budgetMonth,
  budgetView,
  category,
  categoryGroup,
  envelope,
} from "#testing/fixtures";
import { BudgetAskEvents, BudgetAskSchema } from "../ask.ts";
import { categoryFigure } from "../figure.ts";
import { UNFOLDED } from "../folding.ts";
import { BudgetWriteSchema } from "../writes.ts";
import { BudgetGrid } from "./BudgetGrid.ts";

const MONTH = "2026-07";

const food = category("food", "usual");

const usual = categoryGroup("usual", [
  food,
  category("snacks", "usual", "food"),
  category("rent", "usual"),
]);

const income = categoryGroup("income", [category("salary", "income")]);

const month = budgetMonth(MONTH, {
  summary: envelope({ income: 310_000, toBudget: -12_050, totalBudgeted: -30_000 }),
  categories: [
    budgetCell("food", {
      budgeted: 25_000,
      spent: -1234,
      balance: 23_766,
      total: { budgeted: 30_000, spent: -2234, balance: 27_766 },
    }),
    budgetCell("snacks", { budgeted: 5000, spent: -1000, balance: 4000 }),
    budgetCell("rent", { spent: -9000, balance: -9000, carryover: true }),
    budgetCell("salary", { spent: 310_000 }),
  ],
  groups: [
    { id: "usual", budgeted: 30_000, spent: -11_234, balance: 18_766 },
    { id: "income", budgeted: 0, spent: 310_000, balance: 0 },
  ],
});

const grid = HtmlScene.make(BudgetGrid, {
  view: budgetView([usual, income], [month]),
  targets: [],
  showHidden: false,
  folding: UNFOLDED,
}).pipe(Effect.map((scene) => scene.shared(OpenBook, book).expectMount(TrackRowDrag())));

const figure = (label: string) => Locator.attr("aria-label", label);

describe("the budget grid", () => {
  it.effect("shows each figure with its category, its group and its subcategories", () =>
    Effect.gen(function* figures() {
      const scene = yield* grid;

      scene.expect(figure("food spent in 2026-07: -12.34")).toExist();
      scene.expect(Locator.text("-22.34")).toExist();
      scene.expect(figure("usual spent in 2026-07: -112.34")).toExist();
      scene.expect(figure("income received in 2026-07: 3,100.00")).toExist();
      scene.expect(figure("salary received in 2026-07: 3,100.00")).toExist();
    }),
  );

  it.effect("opens the records of a figure, with the subcategories it counts", () =>
    Effect.gen(function* records() {
      const scene = yield* grid;

      scene.click(figure("food spent in 2026-07: -12.34")).emitted(
        BudgetAskEvents.Asked({
          ask: BudgetAskSchema.Records({ figure: categoryFigure(usual, food, MONTH) }),
        }),
      );
    }),
  );

  it.effect("budgets what was typed into a cell", () =>
    Effect.gen(function* budgets() {
      const scene = yield* grid;

      scene
        .childEmit(AmountInput, `rent:${MONTH}`, AmountInputEvents.Committed({ amount: 98_000 }))
        .emitted(
          BudgetAskEvents.Asked({
            ask: BudgetAskSchema.Write({
              write: BudgetWriteSchema.SetAmount({
                month: MONTH,
                category: "rent",
                amount: 98_000,
              }),
            }),
          }),
        );
    }),
  );
});

describe("dragging a row", () => {
  const live = HtmlLocator.role("status");

  it.effect("says where it is, marks the drop, and moves it when it is let go", () =>
    Effect.gen(function* drags() {
      const scene = yield* grid;

      scene.mounted(TrackRowDrag, RowDragFact.LiftedRow({ row: "category:rent" }));
      scene.expect(live).toHaveText("Picked up rent.");
      scene.mounted(TrackRowDrag, RowDragFact.HoveredRow({ row: "category:food", fraction: 0.1 }));
      scene.expect(live).toHaveText("Over food.");
      scene.mounted(TrackRowDrag, RowDragFact.DroppedRow()).emitted(
        BudgetAskEvents.Asked({
          ask: BudgetAskSchema.Write({
            write: BudgetWriteSchema.PlaceCategory({
              category: "rent",
              groupId: "usual",
              parent: null,
              before: "food",
            }),
          }),
        }),
      );
      scene.expect(live).toHaveText("Moved rent.");
    }),
  );

  it.effect("stays where it was across the sections, and after Escape", () =>
    Effect.gen(function* stays() {
      const scene = yield* grid;

      scene.mounted(TrackRowDrag, RowDragFact.LiftedRow({ row: "category:rent" }));
      scene.mounted(
        TrackRowDrag,
        RowDragFact.HoveredRow({ row: "category:salary", fraction: 0.1 }),
      );
      scene.mounted(TrackRowDrag, RowDragFact.DroppedRow());
      scene.expect(live).toHaveText("rent stays where it was.");
      scene.mounted(TrackRowDrag, RowDragFact.LiftedRow({ row: "group:usual" }));
      scene.mounted(TrackRowDrag, RowDragFact.ReturnedRow());
      scene.expect(live).toHaveText("Cancelled moving usual.");
    }),
  );
});
