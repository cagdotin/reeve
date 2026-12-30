import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { PageAlert } from "#shell/components/PageAlert";
import { SuggestAccountRules } from "../queries/SuggestAccountRules.ts";
import { SuggestedAccount } from "./SuggestedAccount.ts";

const AccountSuggestionsMessage = UiSchema.TaggedEnum({ ClickedReview: {}, Closed: {} });

export const AccountSuggestions = Html.component({
  name: "AccountSuggestions",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: AccountSuggestionsMessage,
  reads: { book: OpenBook },
  queries: {
    suggested: { query: SuggestAccountRules, args: ({ reads }) => inBook(reads.book, {}) },
  },
}).make({
  init: () => ({ open: false }),
  update: {
    ClickedReview: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
  },
  view: (h, model) => {
    const { suggestions } = AsyncResult.getOrElse(h.queries.suggested, () => ({
      suggestions: [],
    }));

    return h.div.class("contents").children(
      suggestions.length === 0
        ? null
        : PageAlert(h, {
            key: "account-numbers",
            variant: "info",
            title: `${plural(suggestions.length, "account number")} worth a rule`,
            description:
              "From what your banks sent: a payee they always go to, or your own account.",
            action: Button(h, { variant: "ghost" })
              .on("click", AccountSuggestionsMessage.ClickedReview())
              .children("Review"),
          }),
      Dialog(h, {
        key: "review",
        open: model.open,
        class: "max-w-lg",
        panelClass: "grid grid-cols-1 gap-3",
        title: "Account numbers worth a rule",
        description:
          "A rule on the other party's account number holds when the bank changes its text. Numbers seen under several names, as a card clearing account or Klarna, are left out.",
        onClose: AccountSuggestionsMessage.Closed(),
        children: [
          suggestions.length === 0
            ? h.p.class("text-sm text-muted-foreground").children("Nothing left to review.")
            : null,
          ...suggestions.map((suggestion) =>
            SuggestedAccount(h, { key: suggestion.accountNumber, props: { suggestion } }),
          ),
        ],
        footer: [
          Button(h, { variant: "ghost" })
            .on("click", AccountSuggestionsMessage.Closed())
            .children("Done"),
        ],
      }),
    );
  },
});
