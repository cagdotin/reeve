import type { BudgetView, CategoryGroup } from "@reeve/contract";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown, Plus } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import type { MenuGroup } from "@reeve/ui-next/menu";
import { ReturnFocus } from "@reeve/ui-next/return-focus";
import { inBook } from "#api/book-data";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { CategoryDialog } from "#categories/components/CategoryDialog";
import { CategoryRequestSchema } from "#categories/request";
import { onKey } from "#keys/keys";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { SavePreference } from "#preferences/services/SavePreference";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { Screen } from "#shell/components/Screen";
import { TargetDialog } from "#targets/components/TargetDialog";
import { ListTargets } from "#targets/queries/ListTargets";
import { TargetRequestSchema } from "#targets/request";
import { Notify, ToastSchema } from "#toasts/services/Notify";
import { AmountRequestSchema } from "../amounts.ts";
import { BudgetAskSchema } from "../ask.ts";
import {
  everythingFolded,
  FoldingSchema,
  isAnyFolded,
  toggledId,
  UNFOLDED,
  writeFolded,
} from "../folding.ts";
import type { Folding } from "../folding.ts";
import { monthsLabel, reachOf } from "../months.ts";
import { GetBudget } from "../queries/GetBudget.ts";
import { SavedViewSchema } from "../queries/SavedView.ts";
import { budgetPane, BudgetRequestSchema } from "../request.ts";
import { viewMenu } from "../view-menu.ts";
import { BudgetWriteSchema, commandFor } from "../writes.ts";
import type { BudgetWrite } from "../writes.ts";
import { AmountDialog } from "./AmountDialog.ts";
import { BudgetGrid } from "./BudgetGrid.ts";
import { BudgetPane } from "./BudgetPane.ts";
import { PhoneBudget } from "./PhoneBudget.ts";

export const BudgetMonthsMessage = UiSchema.TaggedEnum({
  PickedView: { choice: Schema.String },
  PressedMonthKey: { choice: Schema.Literals(["previous", "this", "next"]) },
  PickedNew: { choice: Schema.String },
  Asked: { ask: BudgetAskSchema },
  AnsweredAmount: { write: BudgetWriteSchema },
  FinishedWrite: { toast: Schema.NullOr(ToastSchema) },
  ClosedDialog: {},
});

const DialogSchema = UiSchema.TaggedEnum({
  Category: { request: CategoryRequestSchema },
  Amount: { request: AmountRequestSchema },
  Targets: { request: TargetRequestSchema },
});

const NO_GROUPS: readonly CategoryGroup[] = [];

const groupsIn = (result: AsyncResult.AsyncResult<BudgetView, unknown>) =>
  Option.match(AsyncResult.value(result), {
    onNone: () => NO_GROUPS,
    onSome: ({ groups }) => groups,
  });

export const BudgetMonthsDefinition = Html.component({
  name: "BudgetMonths",
  props: Schema.Struct({ month: Schema.String, saved: SavedViewSchema }),
  model: Schema.Struct({
    count: Schema.Finite,
    folding: FoldingSchema,
    showHidden: Schema.Boolean,
    dialog: Schema.NullOr(DialogSchema),
    dialogOpen: Schema.Boolean,
    asked: Schema.Finite,
  }),
  message: BudgetMonthsMessage,
  reads: { book: OpenBook, pane: Pane, screen: Screen },
  queries: {
    budget: {
      query: GetBudget,
      args: ({ model, props, reads }) =>
        inBook(reads.book, {
          month: props.month,
          count: reads.screen.phone ? 1 : model.count,
        }),
    },
    targets: {
      query: ListTargets,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
});

const savingFolds = ({ groups, rows }: Folding) => [
  SavePreference.make({ name: "collapsedGroups", value: writeFolded(groups) }),
  SavePreference.make({ name: "collapsedCategories", value: writeFolded(rows) }),
];

const NEW_MENU: readonly MenuGroup[] = [
  {
    id: "new",
    items: [
      { value: "category", label: "New category" },
      { value: "group", label: "New group" },
    ],
  },
];

const steps = BudgetMonthsDefinition.update(($, _message) => $.model);

type Step = Parameters<typeof steps>[0];

const write = ($: Step, change: BudgetWrite) =>
  $.run(commandFor($.reads.book, change, (toast) => BudgetMonthsMessage.FinishedWrite({ toast })));

const goToMonth = ($: Step, month: string) =>
  $.run(goToRoute(AppRoute.Budget({ search: { month } })));

const reach = ($: Step) =>
  reachOf(
    Option.getOrUndefined(AsyncResult.value($.queries.budget))?.range,
    $.props.month,
    $.reads.screen.phone ? 1 : $.model.count,
  );

const stepMonth = ($: Step, choice: "previous" | "this" | "next") => {
  const { canGoBack, canGoForward } = reach($);

  if (choice === "this") {
    return goToMonth($, currentMonth());
  }

  if (choice === "previous") {
    return canGoBack ? goToMonth($, addMonths($.props.month, -1)) : $.model;
  }

  return canGoForward ? goToMonth($, addMonths($.props.month, 1)) : $.model;
};

const fold = ($: Step, change: (folding: Folding) => Folding) => {
  const folding = change($.model.folding);

  return $.evolve({ folding }).run(...savingFolds(folding));
};

const openDialog = ($: Step, dialog: typeof DialogSchema.Type) =>
  $.evolve({ dialog, dialogOpen: true, asked: (asked) => asked + 1 });

export const BudgetMonths = BudgetMonthsDefinition.make({
  init: ($) => ({ ...$.props.saved, showHidden: false, dialog: null, dialogOpen: false, asked: 0 }),
  update: ($, message) =>
    BudgetMonthsMessage.match(message, {
      PressedMonthKey: ({ choice }) => stepMonth($, choice),
      PickedView: ({ choice }) => {
        if (choice === "previous" || choice === "this" || choice === "next") {
          return stepMonth($, choice);
        }

        if (choice === "hidden") {
          return $.evolve({ showHidden: (shown) => !shown });
        }

        if (choice === "fold") {
          const groups = groupsIn($.queries.budget);

          return fold($, (folding) =>
            isAnyFolded(folding, groups) ? UNFOLDED : everythingFolded(groups),
          );
        }

        return $.evolve({ count: Number(choice) }).run(
          SavePreference.make({ name: "budgetMonths", value: choice }),
        );
      },
      PickedNew: ({ choice }) =>
        openDialog(
          $,
          DialogSchema.Category({
            request:
              choice === "group"
                ? CategoryRequestSchema.CreatingGroup()
                : CategoryRequestSchema.CreatingCategory({ group: null, parent: null }),
          }),
        ),
      Asked: ({ ask }) =>
        BudgetAskSchema.match(ask, {
          Write: (asked) => write($, asked.write),
          Amount: ({ request }) => openDialog($, DialogSchema.Amount({ request })),
          Category: ({ request }) => openDialog($, DialogSchema.Category({ request })),
          Targets: ({ request }) => openDialog($, DialogSchema.Targets({ request })),
          Records: ({ figure }) =>
            $.send(Pane, budgetPane.open(BudgetRequestSchema.Listing({ figure }))),
          FoldGroup: ({ group }) =>
            fold($, (folding) => ({ ...folding, groups: toggledId(folding.groups, group) })),
          FoldRow: ({ category }) =>
            fold($, (folding) => ({ ...folding, rows: toggledId(folding.rows, category) })),
        }),
      AnsweredAmount: (answer) =>
        $.evolve({ dialogOpen: false }).run(
          commandFor($.reads.book, answer.write, (toast) =>
            BudgetMonthsMessage.FinishedWrite({ toast }),
          ),
        ),
      FinishedWrite: ({ toast }) => (toast === null ? $.model : $.run(Notify.make(toast))),
      ClosedDialog: () => $.evolve({ dialogOpen: false }),
    }),
  subscriptions: () => [
    HtmlSubscription.keySequences([
      ...onKey("previousMonth", BudgetMonthsMessage.PressedMonthKey({ choice: "previous" })),
      ...onKey("nextMonth", BudgetMonthsMessage.PressedMonthKey({ choice: "next" })),
      ...onKey("thisMonth", BudgetMonthsMessage.PressedMonthKey({ choice: "this" })),
    ]),
  ],
  view: (h, model) => {
    const { budget } = h.queries;
    const { book, pane, screen } = h.reads;
    const { month } = h.props;
    const { folding } = model;
    const count = screen.phone ? 1 : model.count;
    const groups = groupsIn(budget);
    const targets = AsyncResult.getOrElse(h.queries.targets, () => []);
    const request = budgetPane.shown(pane);
    const range = Option.getOrUndefined(AsyncResult.value(budget))?.range;

    const newMenu = Menu(h, {
      key: "new",
      align: "end",
      disabled: !isLoaded(budget),
      groups: NEW_MENU,
      onPick: (choice) => BudgetMonthsMessage.PickedNew({ choice }),
      trigger: (trigger) =>
        trigger({
          element: Button(h, { variant: "ghost" }).children(Icon(h, Plus), "New"),
        }),
    });

    const budgetView = Menu(h, {
      key: "view",
      align: "end",
      groups: viewMenu({
        ...reachOf(range, month, count),
        phone: screen.phone,
        count,
        showHidden: model.showHidden,
        anyFolded: isAnyFolded(folding, groups),
      }),
      onPick: (choice) => BudgetMonthsMessage.PickedView({ choice }),
      trigger: (trigger) =>
        trigger({
          element: Button(h, { variant: "ghost" }).children(
            h.span.class("sr-only").children("Budget view: "),
            monthsLabel(month, count),
            Icon(h, ChevronDown),
          ),
        }),
    });

    const onEmit = {
      Asked: (event: { readonly ask: typeof BudgetAskSchema.Type }) =>
        BudgetMonthsMessage.Asked({ ask: event.ask }),
    };

    const closes = { Closed: () => BudgetMonthsMessage.ClosedDialog() };

    const dialog =
      model.dialog === null
        ? null
        : DialogSchema.match(model.dialog, {
            Category: (asked) =>
              CategoryDialog(h, {
                key: `category:${model.asked}`,
                props: { open: model.dialogOpen, request: asked.request, groups },
                onEmit: closes,
              }),
            Amount: (asked) =>
              AmountDialog(h, {
                key: `amount:${model.asked}`,
                props: { open: model.dialogOpen, request: asked.request, groups },
                onEmit: {
                  ...closes,
                  Answered: (answer) => BudgetMonthsMessage.AnsweredAmount({ write: answer.write }),
                },
              }),
            Targets: (asked) =>
              TargetDialog(h, {
                key: `targets:${model.asked}`,
                props: { open: model.dialogOpen, request: asked.request, groups },
                onEmit: closes,
              }),
          });

    return Page(h, {
      title: "Budget",
      width: "window",
      actions: h.div.class("contents").children(newMenu, budgetView),
      children: [
        QueryBody(h, budget, (view) => {
          const props = { view, targets, showHidden: model.showHidden, folding };
          const { uncategorized } = view;

          return h.div(
            uncategorized.count === 0
              ? null
              : PageAlert(h, {
                  key: "uncategorized",
                  variant: "warning",
                  title: h.span.children(
                    `${uncategorized.count} uncategorized ${uncategorized.count === 1 ? "transaction" : "transactions"} worth `,
                    Money(h, book, { amount: -uncategorized.amount, tone: "none" }),
                    " not counted in the budget",
                  ),
                  action: ButtonLink(
                    h,
                    AppRoute.Register.href({ params: { account: "uncategorized" } }),
                    { variant: "ghost" },
                  ).children("Categorize"),
                }),
            screen.phone
              ? PhoneBudget(h, { key: "phone", props, onEmit })
              : BudgetGrid(h, { key: "grid", props, onEmit }),
          );
        }),
        h.div
          .key("dialog")
          .class("contents")
          .onMount(ReturnFocus({ open: model.dialogOpen }))
          .children(dialog),
        request === null
          ? null
          : BudgetPane(h, { key: `records:${pane.opened}`, props: { request } }),
      ],
    });
  },
});
