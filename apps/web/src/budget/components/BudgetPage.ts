import { currentMonth } from "@reeve/contract/rules";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { CreateCategory } from "#categories/services/CreateCategory";
import { CreateCategoryGroup } from "#categories/services/CreateCategoryGroup";
import { DeleteCategory } from "#categories/services/DeleteCategory";
import { DeleteCategoryGroup } from "#categories/services/DeleteCategoryGroup";
import { MoveCategory } from "#categories/services/MoveCategory";
import { MoveCategoryGroup } from "#categories/services/MoveCategoryGroup";
import { UpdateCategory } from "#categories/services/UpdateCategory";
import { UpdateCategoryGroup } from "#categories/services/UpdateCategoryGroup";
import { SetNote } from "#notes/services/SetNote";
import { ListRules } from "#rules/queries/ListRules";
import { recordEditorLayer } from "#register/layers";
import { ListTransactions } from "#register/queries/ListTransactions";
import { ListSchedules } from "#schedules/queries/ListSchedules";
import { GetCategoryTargets } from "#targets/queries/GetCategoryTargets";
import { ListTargets } from "#targets/queries/ListTargets";
import { PreviewTargets } from "#targets/queries/PreviewTargets";
import { ApplyCategoryTemplates } from "#targets/services/ApplyCategoryTemplates";
import { ApplyGroupTemplates } from "#targets/services/ApplyGroupTemplates";
import { ApplyTemplates } from "#targets/services/ApplyTemplates";
import { CheckTemplates } from "#targets/services/CheckTemplates";
import { CleanupTemplates } from "#targets/services/CleanupTemplates";
import { OverwriteTemplates } from "#targets/services/OverwriteTemplates";
import { SetCategoryTargets } from "#targets/services/SetCategoryTargets";
import { BudgetTransactions } from "../queries/BudgetTransactions.ts";
import { GetBudget } from "../queries/GetBudget.ts";
import { ApplyBudgetAction } from "../services/ApplyBudgetAction.ts";
import { CoverOverbudgeted } from "../services/CoverOverbudgeted.ts";
import { CoverOverspending } from "../services/CoverOverspending.ts";
import { HoldForNextMonth } from "../services/HoldForNextMonth.ts";
import { MoveBudget } from "../services/MoveBudget.ts";
import { ResetHold } from "../services/ResetHold.ts";
import { SetBudget } from "../services/SetBudget.ts";
import { SetCarryover } from "../services/SetCarryover.ts";
import { SavedView } from "../queries/SavedView.ts";
import { AppRoute } from "#routes";
import { BudgetMonths } from "./BudgetMonths.ts";

export const BudgetPageNoDeps = Html.component({
  name: "BudgetPage",
  props: Schema.Struct({ route: AppRoute.subset(["Budget"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { saved: { query: SavedView, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.class("contents").children(
      Option.match(AsyncResult.value(h.queries.saved), {
        onNone: () => null,
        onSome: (saved) =>
          BudgetMonths(h, {
            props: { saved, month: h.props.route.search.month ?? currentMonth() },
          }),
      }),
    ),
});

const budgetLayer = Layer.mergeAll(
  ApplyBudgetAction.layer,
  ApplyCategoryTemplates.layer,
  ApplyGroupTemplates.layer,
  ApplyTemplates.layer,
  BudgetTransactions.layer,
  CheckTemplates.layer,
  CleanupTemplates.layer,
  CoverOverbudgeted.layer,
  CoverOverspending.layer,
  CreateCategory.layer,
  CreateCategoryGroup.layer,
  DeleteCategory.layer,
  DeleteCategoryGroup.layer,
  GetBudget.layer,
  GetCategoryTargets.layer,
  HoldForNextMonth.layer,
  ListRules.layer,
  ListSchedules.layer,
  ListTransactions.layer,
  ListTargets.layer,
  recordEditorLayer,
  MoveBudget.layer,
  MoveCategory.layer,
  MoveCategoryGroup.layer,
  OverwriteTemplates.layer,
  PreviewTargets.layer,
  SavedView.layer,
  ResetHold.layer,
  SetBudget.layer,
  SetCarryover.layer,
  SetCategoryTargets.layer,
  SetNote.layer,
  UpdateCategory.layer,
  UpdateCategoryGroup.layer,
);

export const BudgetPage = BudgetPageNoDeps.pipe(Component.provide(budgetLayer));
