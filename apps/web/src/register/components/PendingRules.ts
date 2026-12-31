import { whenDone } from "#api/operation";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { scopeInput } from "#accounts/scope";
import { inBook, writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { PageAlert } from "#shell/components/PageAlert";
import { Notify } from "#toasts/services/Notify";
import { ApplyRuleCategories, PendingRuleCategories } from "#api/operations";

const PendingRulesMessage = UiSchema.TaggedEnum({
  ClickedApply: {},
  SucceededApply: { categorized: Schema.Finite },
});

export const PendingRules = Html.component({
  name: "PendingRules",
  props: Schema.Struct({ scope: Schema.String }),
  model: Schema.Null,
  message: PendingRulesMessage,
  reads: { book: OpenBook },
  queries: {
    pending: {
      query: PendingRuleCategories,
      args: ({ props, reads }) => inBook(reads.book, scopeInput(props.scope)),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedApply: ($) =>
      $.run(
        ApplyRuleCategories.make(writeTo($.reads.book, scopeInput($.props.scope))).pipe(
          Command.map(
            whenDone(({ categorized }) =>
              PendingRulesMessage.SucceededApply({ categorized: categorized.length }),
            ),
          ),
        ),
      ),
    SucceededApply: ($, { categorized }) =>
      $.run(
        Notify.make({
          type: "success",
          title: `Categorized ${plural(categorized, "transaction")} by their rules`,
        }),
      ),
  },
  view: (h) => {
    const { transactions } = AsyncResult.getOrElse(h.queries.pending, () => ({
      transactions: [],
    }));
    return h.div.class("contents").children(
      transactions.length === 0
        ? null
        : PageAlert(h, {
            key: "pending-rules",
            variant: "info",
            title: `${plural(transactions.length, "transaction")} without a category match a category rule`,
            description: "Sets only the category. Categories you picked stay.",
            action: Button(h, { variant: "ghost", loading: h.isRunning(ApplyRuleCategories) })
              .on("click", PendingRulesMessage.ClickedApply())
              .children("Apply rules"),
          }),
    );
  },
});
