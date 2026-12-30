import type { Book } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { describeFailure } from "#api/failure";
import { MoveCategory } from "#categories/services/MoveCategory";
import { MoveCategoryGroup } from "#categories/services/MoveCategoryGroup";
import { UpdateCategory } from "#categories/services/UpdateCategory";
import { UpdateCategoryGroup } from "#categories/services/UpdateCategoryGroup";
import { ApplyCategoryTemplates } from "#targets/services/ApplyCategoryTemplates";
import { ApplyGroupTemplates } from "#targets/services/ApplyGroupTemplates";
import { ApplyTemplates } from "#targets/services/ApplyTemplates";
import { CheckTemplates } from "#targets/services/CheckTemplates";
import { CleanupTemplates } from "#targets/services/CleanupTemplates";
import { OverwriteTemplates } from "#targets/services/OverwriteTemplates";
import { appliedToast, checkToast, cleanupToast } from "#targets/toasts";
import type { Toast } from "#toasts/services/Notify";
import { BudgetActionSchema } from "./actions.ts";
import { ApplyBudgetAction } from "./services/ApplyBudgetAction.ts";
import { CoverOverbudgeted } from "./services/CoverOverbudgeted.ts";
import { CoverOverspending } from "./services/CoverOverspending.ts";
import { HoldForNextMonth } from "./services/HoldForNextMonth.ts";
import { MoveBudget } from "./services/MoveBudget.ts";
import { ResetHold } from "./services/ResetHold.ts";
import { SetBudget } from "./services/SetBudget.ts";
import { SetCarryover } from "./services/SetCarryover.ts";

const month = Schema.String;

const category = Schema.String;

export const BudgetWriteSchema = UiSchema.TaggedEnum({
  SetAmount: { month, category, amount: Schema.Finite },
  RunAction: { month, action: BudgetActionSchema, category: Schema.NullOr(category) },
  RollOver: { month, category, carryover: Schema.Boolean },
  Move: { month, from: Schema.String, to: Schema.String, amount: Schema.Finite },
  CoverSpending: { month, category, from: Schema.String },
  CoverBudgeting: { month, category },
  Hold: { month, amount: Schema.Finite },
  ReleaseHold: { month },
  ApplyTargets: { month },
  OverwriteWithTargets: { month },
  ApplyCategoryTargets: { month, category },
  ApplyGroupTargets: { month, group: Schema.String },
  CleanUp: { month },
  CheckTargets: {},
  HideCategory: { category, hidden: Schema.Boolean },
  HideGroup: { group: Schema.String, hidden: Schema.Boolean },
  PlaceGroup: { group: Schema.String, before: Schema.NullOr(Schema.String) },
  PlaceCategory: {
    category,
    groupId: Schema.String,
    parent: Schema.NullOr(Schema.String),
    before: Schema.NullOr(Schema.String),
  },
});

export type BudgetWrite = typeof BudgetWriteSchema.Type;

type Problem = Parameters<typeof describeFailure>[0];

export const commandFor = <M>(
  book: Pick<Book, "id">,
  write: BudgetWrite,
  finished: (toast: Toast | null) => M,
) => {
  const params = { book: book.id };

  const onFailure = (problem: Problem) =>
    finished({ type: "error", title: describeFailure(problem).message });

  const silently = { onSuccess: () => finished(null), onFailure };

  const telling = <A>(toast: (result: A) => Toast) => ({
    onSuccess: (result: A) => finished(toast(result)),
    onFailure,
  });

  return BudgetWriteSchema.match(write, {
    SetAmount: ({ amount, category: id, month: at }) =>
      SetBudget.make({ params: { ...params, month: at, category: id }, payload: { amount } }).pipe(
        Command.match(silently),
      ),
    RunAction: ({ action, category: id, month: at }) =>
      ApplyBudgetAction.make({
        params: { ...params, month: at },
        payload: id === null ? { action } : { action, category: id },
      }).pipe(Command.match(silently)),
    RollOver: ({ carryover, category: id, month: at }) =>
      SetCarryover.make({
        params: { ...params, month: at, category: id },
        payload: { carryover },
      }).pipe(Command.match(silently)),
    Move: ({ amount, from, month: at, to }) =>
      MoveBudget.make({ params: { ...params, month: at }, payload: { from, to, amount } }).pipe(
        Command.match(silently),
      ),
    CoverSpending: ({ category: id, from, month: at }) =>
      CoverOverspending.make({
        params: { ...params, month: at },
        payload: { category: id, from },
      }).pipe(Command.match(silently)),
    CoverBudgeting: ({ category: id, month: at }) =>
      CoverOverbudgeted.make({
        params: { ...params, month: at },
        payload: { category: id },
      }).pipe(Command.match(silently)),
    Hold: ({ amount, month: at }) =>
      HoldForNextMonth.make({ params: { ...params, month: at }, payload: { amount } }).pipe(
        Command.match(silently),
      ),
    ReleaseHold: ({ month: at }) =>
      ResetHold.make({ params: { ...params, month: at } }).pipe(Command.match(silently)),
    ApplyTargets: ({ month: at }) =>
      ApplyTemplates.make({ params: { ...params, month: at } }).pipe(
        Command.match(telling(appliedToast)),
      ),
    OverwriteWithTargets: ({ month: at }) =>
      OverwriteTemplates.make({ params: { ...params, month: at } }).pipe(
        Command.match(telling(appliedToast)),
      ),
    ApplyCategoryTargets: ({ category: id, month: at }) =>
      ApplyCategoryTemplates.make({ params: { ...params, month: at, category: id } }).pipe(
        Command.match(telling(appliedToast)),
      ),
    ApplyGroupTargets: ({ group, month: at }) =>
      ApplyGroupTemplates.make({ params: { ...params, month: at, group } }).pipe(
        Command.match(telling(appliedToast)),
      ),
    CleanUp: ({ month: at }) =>
      CleanupTemplates.make({ params: { ...params, month: at } }).pipe(
        Command.match(telling(cleanupToast)),
      ),
    CheckTargets: () => CheckTemplates.make({ params }).pipe(Command.match(telling(checkToast))),
    HideCategory: ({ category: id, hidden }) =>
      UpdateCategory.make({ params: { ...params, id }, payload: { hidden } }).pipe(
        Command.match(silently),
      ),
    HideGroup: ({ group, hidden }) =>
      UpdateCategoryGroup.make({ params: { ...params, id: group }, payload: { hidden } }).pipe(
        Command.match(silently),
      ),
    PlaceGroup: ({ before, group }) =>
      MoveCategoryGroup.make({ params: { ...params, id: group }, payload: { before } }).pipe(
        Command.match(silently),
      ),
    PlaceCategory: ({ before, category: id, groupId, parent }) =>
      MoveCategory.make({
        params: { ...params, id },
        payload: { groupId, parent, before },
      }).pipe(Command.match(silently)),
  });
};
