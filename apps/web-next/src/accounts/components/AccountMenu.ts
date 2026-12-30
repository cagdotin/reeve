import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Ellipsis } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { ImportDialog } from "#register/components/ImportDialog";
import { notifyFailure } from "#toasts/services/Notify";
import { AccountActionSchema, accountMenu } from "../account-menu.ts";
import { ExportTransactions } from "../services/ExportTransactions.ts";
import { ReopenAccount } from "../services/ReopenAccount.ts";
import { UpdateAccount } from "../services/UpdateAccount.ts";
import { CloseDialog } from "./CloseDialog.ts";
import { ReconcileDialog } from "./ReconcileDialog.ts";
import { RenameDialog } from "./RenameDialog.ts";

const AccountMenuMessage = UiSchema.TaggedEnum({
  PickedAction: { action: AccountActionSchema },
  ClosedDialog: {},
  FailedChange: FailureSchema.fields,
});

const isAction = Schema.is(AccountActionSchema);

const reported = {
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) =>
    AccountMenuMessage.FailedChange(describeFailure(problem)),
};

const DIALOGS = {
  import: ImportDialog,
  rename: RenameDialog,
  reconcile: ReconcileDialog,
  close: CloseDialog,
};

const DialogSchema = Schema.Literals(["import", "rename", "reconcile", "close"]);

export const AccountMenu = Html.component({
  name: "AccountMenu",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({
    dialog: Schema.NullOr(DialogSchema),
    open: Schema.Boolean,
    opened: Schema.Finite,
  }),
  message: AccountMenuMessage,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ dialog: null, open: false, opened: 0 }),
  update: {
    PickedAction: ($, { action }) => {
      const { account } = $.props;
      const params = { book: $.reads.book.id, id: account.id };

      if (action === "reopen") {
        return $.run(ReopenAccount.make({ params }).pipe(Command.match(reported)));
      }

      if (action === "move") {
        return $.run(
          UpdateAccount.make({ params, payload: { onBudget: !account.onBudget } }).pipe(
            Command.match(reported),
          ),
        );
      }

      return action === "export"
        ? $.run(
            ExportTransactions.make({
              book: params.book,
              account: account.id,
              name: account.name,
            }).pipe(Command.match(reported)),
          )
        : $.evolve({ dialog: action, open: true, opened: (opened) => opened + 1 });
    },
    ClosedDialog: ($) => $.evolve({ open: false }),
    FailedChange: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { dialog, open, opened }) => {
    const { account } = h.props;

    return h.div.class("contents").children(
      Menu(h, {
        key: "account",
        align: "end",
        groups: accountMenu(account),
        onPick: (value) =>
          isAction(value) ? AccountMenuMessage.PickedAction({ action: value }) : undefined,
        trigger: (trigger) =>
          trigger({
            element: Button(h, { size: "icon", variant: "ghost" })
              .attr("aria-label", "Account actions")
              .children(Icon(h, Ellipsis)),
          }),
      }),
      dialog === null
        ? null
        : DIALOGS[dialog](h, {
            key: `${dialog}:${opened}`,
            props: { account, open },
            onEmit: { Closed: () => AccountMenuMessage.ClosedDialog() },
          }),
    );
  },
});
