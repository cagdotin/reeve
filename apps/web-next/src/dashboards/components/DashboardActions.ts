import { DashboardPage } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { Ellipsis } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { movedBy } from "../choose.ts";
import { actionsMenu, questionOf } from "../dashboard-menus.ts";
import { DeleteDashboard } from "../services/DeleteDashboard.ts";
import { DuplicateDashboard } from "../services/DuplicateDashboard.ts";
import { RenameDashboard } from "../services/RenameDashboard.ts";
import { ReorderDashboards } from "../services/ReorderDashboards.ts";
import { ResetDashboard } from "../services/ResetDashboard.ts";
import { SetDefaultDashboard } from "../services/SetDefaultDashboard.ts";
import { showsFresh } from "../services/shows-fresh.ts";
import { dashboardAt } from "./DashboardSelector.ts";

const QuestionSchema = Schema.Literals(["reset", "delete"]);

export const DashboardActionsMessage = UiSchema.TaggedEnum({
  PickedItem: { value: Schema.String },
  ClosedDialog: {},
  SavedName: { name: Schema.String },
  SavedCopy: { name: Schema.String },
  ClickedConfirm: {},
  SucceededDuplicate: { id: Schema.String },
  SucceededDelete: {},
  FailedWrite: FailureSchema.fields,
});

const onFailure = (problem: { readonly message: string }) =>
  DashboardActionsMessage.FailedWrite(describeFailure(problem));

const reported = { onSuccess: () => Component.noop, onFailure };

export const DashboardActions = Html.component({
  name: "DashboardActions",
  props: Schema.Struct({ dashboards: Schema.Array(DashboardPage), shown: DashboardPage }),
  model: Schema.Struct({
    open: Schema.NullOr(Schema.Literals(["rename", "duplicate", "question"])),
    question: QuestionSchema,
  }),
  message: DashboardActionsMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ open: null, question: "reset" }),
  update: ($, message) => {
    const { book } = $.reads;
    const { dashboards, shown } = $.props;
    const params = { book: book.id, id: shown.id };

    const reorder = (by: -1 | 1) => {
      const ids = movedBy(
        dashboards.map(({ id }) => id),
        shown.id,
        by,
      );

      return $.run(ReorderDashboards.make(writeTo(book, { ids })).pipe(Command.match(reported)));
    };

    const pick = (value: string) => {
      switch (value) {
        case "rename":
        case "duplicate": {
          return $.evolve({ open: value });
        }

        case "reset":
        case "delete": {
          return $.evolve({ open: "question", question: value });
        }

        case "default": {
          return $.run(SetDefaultDashboard.make({ params }).pipe(Command.match(reported)));
        }

        case "earlier": {
          return reorder(-1);
        }

        case "later": {
          return reorder(1);
        }

        default: {
          return $.model;
        }
      }
    };

    return DashboardActionsMessage.match(message, {
      PickedItem: ({ value }) => pick(value),
      ClosedDialog: () => $.evolve({ open: null }),
      SavedName: ({ name }) =>
        $.evolve({ open: null }).run(
          RenameDashboard.make({ params, payload: { name } }).pipe(Command.match(reported)),
        ),
      SavedCopy: ({ name }) =>
        $.evolve({ open: null }).run(
          DuplicateDashboard.make({ params, payload: { name } }).pipe(
            Command.match({
              onSuccess: ({ id }) => DashboardActionsMessage.SucceededDuplicate({ id }),
              onFailure,
            }),
            showsFresh,
          ),
        ),
      ClickedConfirm: () => {
        const closed = $.evolve({ open: null });

        return $.model.question === "reset"
          ? closed.run(ResetDashboard.make({ params }).pipe(Command.match(reported)))
          : closed.run(
              DeleteDashboard.make({ params }).pipe(
                Command.match({
                  onSuccess: () => DashboardActionsMessage.SucceededDelete(),
                  onFailure,
                }),
              ),
            );
      },
      SucceededDuplicate: ({ id }) => $.run(dashboardAt(id)),
      SucceededDelete: () => $.run(goToRoute(AppRoute.Home())),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { dashboards, shown } = h.props;
    const { action, description, title } = questionOf(model.question, dashboards, shown);
    const close = DashboardActionsMessage.ClosedDialog();

    return h.div.class("contents").children(
      Menu(h, {
        key: "actions",
        align: "end",
        groups: actionsMenu(dashboards, shown),
        onPick: (value) => DashboardActionsMessage.PickedItem({ value }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { size: "icon", variant: "ghost" })
              .attr("aria-label", "Dashboard actions")
              .children(Icon(h, Ellipsis)),
          }),
      }),
      NameDialog(h, {
        key: "rename",
        props: { open: model.open === "rename", title: "Rename dashboard", name: shown.name },
        onEmit: {
          Saved: ({ name }) => DashboardActionsMessage.SavedName({ name }),
          Closed: () => close,
        },
      }),
      NameDialog(h, {
        key: "duplicate",
        props: {
          open: model.open === "duplicate",
          title: "Duplicate dashboard",
          name: `${shown.name} copy`,
        },
        onEmit: {
          Saved: ({ name }) => DashboardActionsMessage.SavedCopy({ name }),
          Closed: () => close,
        },
      }),
      AlertDialog(h, {
        key: "question",
        open: model.open === "question",
        title,
        description,
        onClose: close,
        footer: [
          Button(h, { variant: "ghost" }).on("click", close).children("Cancel"),
          Button(h, { variant: "destructive" })
            .on("click", DashboardActionsMessage.ClickedConfirm())
            .children(action),
        ],
      }),
    );
  },
});
