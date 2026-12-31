import type { Book } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { describeFailure } from "#api/failure";
import { whenDone } from "#api/operation";
import {
  ApplyBudgetAction,
  ApplyCategoryTemplates,
  ApplyGroupTemplates,
  ApplyTemplates,
  CleanupTemplates,
  CoverOverbudgeted,
  CoverOverspending,
  HoldForNextMonth,
  MoveBudget,
  MoveCategory,
  MoveCategoryGroup,
  OverwriteTemplates,
  ResetHold,
  SetBudget,
  SetCarryover,
  UpdateCategory,
  UpdateCategoryGroup,
} from "#api/operations";
import { CheckTemplates } from "#targets/services/CheckTemplates";
import { appliedToast, checkToast, cleanupToast } from "#targets/toasts";
import { failureToast } from "#toasts/services/Notify";
import type { Toast } from "#toasts/services/Notify";
import { BudgetActionSchema } from "./actions.ts";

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

export const commandFor = <M>(
  book: Pick<Book, "id">,
  write: BudgetWrite,
  finished: (toast: Toast | null) => M,
) => {
  const params = { book: book.id };
  const silently = Command.map(() => finished(null));
  const telling = <A>(toast: (result: A) => Toast) =>
    Command.map(
      whenDone(
        (result: A) => finished(toast(result)),
        () => finished(null),
      ),
    );

  return BudgetWriteSchema.match(write, {
    SetAmount: ({ amount, category: id, month: at }) =>
      SetBudget.make({ params: { ...params, month: at, category: id }, payload: { amount } }).pipe(
        silently,
      ),
    RunAction: ({ action, category: id, month: at }) =>
      ApplyBudgetAction.make({
        params: { ...params, month: at },
        payload: id === null ? { action } : { action, category: id },
      }).pipe(silently),
    RollOver: ({ carryover, category: id, month: at }) =>
      SetCarryover.make({
        params: { ...params, month: at, category: id },
        payload: { carryover },
      }).pipe(silently),
    Move: ({ amount, from, month: at, to }) =>
      MoveBudget.make({ params: { ...params, month: at }, payload: { from, to, amount } }).pipe(
        silently,
      ),
    CoverSpending: ({ category: id, from, month: at }) =>
      CoverOverspending.make({
        params: { ...params, month: at },
        payload: { category: id, from },
      }).pipe(silently),
    CoverBudgeting: ({ category: id, month: at }) =>
      CoverOverbudgeted.make({
        params: { ...params, month: at },
        payload: { category: id },
      }).pipe(silently),
    Hold: ({ amount, month: at }) =>
      HoldForNextMonth.make({ params: { ...params, month: at }, payload: { amount } }).pipe(
        silently,
      ),
    ReleaseHold: ({ month: at }) =>
      ResetHold.make({ params: { ...params, month: at } }).pipe(silently),
    ApplyTargets: ({ month: at }) =>
      ApplyTemplates.make({ params: { ...params, month: at } }).pipe(telling(appliedToast)),
    OverwriteWithTargets: ({ month: at }) =>
      OverwriteTemplates.make({ params: { ...params, month: at } }).pipe(telling(appliedToast)),
    ApplyCategoryTargets: ({ category: id, month: at }) =>
      ApplyCategoryTemplates.make({ params: { ...params, month: at, category: id } }).pipe(
        telling(appliedToast),
      ),
    ApplyGroupTargets: ({ group, month: at }) =>
      ApplyGroupTemplates.make({ params: { ...params, month: at, group } }).pipe(
        telling(appliedToast),
      ),
    CleanUp: ({ month: at }) =>
      CleanupTemplates.make({ params: { ...params, month: at } }).pipe(telling(cleanupToast)),
    CheckTargets: () =>
      CheckTemplates.make({ params }).pipe(
        Command.match({
          onSuccess: (result) => finished(checkToast(result)),
          onFailure: (problem) => finished(failureToast(describeFailure(problem))),
        }),
      ),
    HideCategory: ({ category: id, hidden }) =>
      UpdateCategory.make({ params: { ...params, id }, payload: { hidden } }).pipe(silently),
    HideGroup: ({ group, hidden }) =>
      UpdateCategoryGroup.make({ params: { ...params, id: group }, payload: { hidden } }).pipe(
        silently,
      ),
    PlaceGroup: ({ before, group }) =>
      MoveCategoryGroup.make({ params: { ...params, id: group }, payload: { before } }).pipe(
        silently,
      ),
    PlaceCategory: ({ before, category: id, groupId, parent }) =>
      MoveCategory.make({
        params: { ...params, id },
        payload: { groupId, parent, before },
      }).pipe(silently),
  });
};
