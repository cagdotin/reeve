import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { ListAccounts } from "../queries/ListAccounts.ts";
import { scopePhrase } from "../scope.ts";

const WHERE = "{where}";

export const ScopeNote = Html.component({
  name: "ScopeNote",
  props: Schema.Struct({ scope: Schema.String, text: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { scope, text } = h.props;
    const accounts = AsyncResult.getOrElse(h.queries.accounts, () => []);
    const where = scopePhrase(scope, accounts.find(({ id }) => id === scope)?.name);

    return h.div
      .class("contents")
      .children(
        scope === "all"
          ? null
          : h.p
              .class("px-3 pt-2 pb-1 text-xs text-muted-foreground")
              .attr("data-testid", "scope-note")
              .children(text.replace(WHERE, where)),
      );
  },
});
