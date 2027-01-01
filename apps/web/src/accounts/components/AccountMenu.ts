import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Ellipsis } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { ReopenAccount, UpdateAccount } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { ImportDialog } from "#register/components/ImportDialog";
import { AccountActionSchema, accountMenu } from "../account-menu.ts";
import { ExportTransactions } from "../services/ExportTransactions.ts";
import { CloseDialog } from "./CloseDialog.ts";
import { DeleteAccountDialog } from "./DeleteAccountDialog.ts";
import { ReconcileDialog } from "./ReconcileDialog.ts";
import { RenameDialog } from "./RenameDialog.ts";

const AccountMenuMessage = UiSchema.TaggedEnum({
  PickedAction: { action: AccountActionSchema },
  ClosedDialog: {},
});

const isAction = Schema.is(AccountActionSchema);

const DIALOGS = {
  import: ImportDialog,
  rename: RenameDialog,
  reconcile: ReconcileDialog,
  close: CloseDialog,
  delete: DeleteAccountDialog,
};

const DialogSchema = Schema.Literals(["import", "rename", "reconcile", "close", "delete"]);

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
        return $.run(ReopenAccount.make({ params }).pipe(Command.asNoop));
      }
      if (action === "move") {
        return $.run(
          UpdateAccount.make({ params, payload: { onBudget: !account.onBudget } }).pipe(
            Command.asNoop,
          ),
        );
      }

      return action === "export"
        ? $.run(
            ExportTransactions.make({
              book: params.book,
              account: account.id,
              name: account.name,
            }).pipe(Command.asNoop),
          )
        : $.evolve({ dialog: action, open: true, opened: (opened) => opened + 1 });
    },
    ClosedDialog: ($) => $.evolve({ open: false }),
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
