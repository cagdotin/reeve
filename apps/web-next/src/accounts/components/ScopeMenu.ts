import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { BankStatus } from "../queries/BankStatus.ts";
import { ListAccounts } from "../queries/ListAccounts.ts";
import { ADD_ACCOUNT, BANK_CONNECTIONS, scopeMenu } from "../scope-menu.ts";
import { rescoped, scopeTitle, shownAt } from "../scope.ts";
import { AccountDialog } from "./AccountDialog.ts";

const ScopeMenuMessage = UiSchema.TaggedEnum({
  PickedItem: { value: Schema.String },
  ClosedDialog: {},
});

export const ScopeMenu = Html.component({
  name: "ScopeMenu",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ adding: Schema.Boolean }),
  message: ScopeMenuMessage,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    banks: { query: BankStatus, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
}).make({
  init: () => ({ adding: false }),
  update: {
    PickedItem: ($, { value }) => {
      if (value === ADD_ACCOUNT) {
        return $.evolve({ adding: true });
      }

      return value === BANK_CONNECTIONS
        ? $.model
        : $.run(goToRoute(rescoped($.props.route, value)));
    },
    ClosedDialog: ($) => $.evolve({ adding: false }),
  },
  view: (h, model) => {
    const accounts = AsyncResult.getOrElse(h.queries.accounts, () => []);
    const shown = shownAt(h.props.route);

    const links = AsyncResult.match(h.queries.banks, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => value.links,
    });

    return h.div.class("contents").children(
      Menu(h, {
        key: "scope",
        align: "start",
        modal: false,
        class: "min-w-64 [&_svg]:size-3.5!",
        groups: scopeMenu({ accounts, book: h.reads.book, links, shown }),
        onPick: (value) => ScopeMenuMessage.PickedItem({ value }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, {
              variant: "ghost",
              class: "max-w-52 shrink-0 app-no-drag",
            }).children(
              h.span.class("sr-only").children("Accounts shown: "),
              h.span
                .class("min-w-0 truncate")
                .children(scopeTitle(shown, accounts.find(({ id }) => id === shown)?.name)),
              Icon(h, ChevronDown),
            ),
          }),
      }),
      AccountDialog(h, {
        props: { open: model.adding },
        onEmit: { Closed: () => ScopeMenuMessage.ClosedDialog() },
      }),
    );
  },
});
