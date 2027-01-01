import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { scopeAt, scopedAccount, shownAt, UNCATEGORIZED } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { ListAccounts } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import type { AppRouteValue } from "#routes";
import { paneView } from "../pane-view.ts";
import { TellShell } from "../services/TellHost.ts";

const accountOf = (route: AppRouteValue) =>
  shownAt(route) === UNCATEGORIZED ? null : scopedAccount(scopeAt(route));

export const HostReporter = Html.component({
  name: "HostReporter",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    accounts: {
      query: ListAccounts,
      args: ({ props, reads }) =>
        accountOf(props.route) === null ? undefined : inBook(reads.book, { closed: true }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const { book, pane } = h.reads;
    const id = accountOf(route);
    const named = Option.getOrElse(AsyncResult.value(h.queries.accounts), () => []).find(
      (account) => account.id === id,
    );
    return h.div.attr("hidden", "").onMount(
      TellShell({
        book: { id: book.id, name: book.settings.name },
        href: AppRoute.print(route),
        page: route._tag,
        account: named === undefined ? null : { id: named.id, name: named.name },
        pane: paneView(pane.request),
        unsaved: pane.unsaved,
      }),
    );
  },
});
