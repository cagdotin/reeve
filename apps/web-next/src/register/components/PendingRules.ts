import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { scopeInput } from "#accounts/scope";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { PageAlert } from "#shell/components/PageAlert";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import { PendingRuleCategories } from "../queries/PendingRuleCategories.ts";
import { ApplyRuleCategories } from "../services/ApplyRuleCategories.ts";

const PendingRulesMessage = UiSchema.TaggedEnum({
  ClickedApply: {},
  SucceededApply: { categorized: Schema.Finite },
  FailedApply: FailureSchema.fields,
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
          Command.match({
            onSuccess: ({ categorized }) =>
              PendingRulesMessage.SucceededApply({ categorized: categorized.length }),
            onFailure: (problem) => PendingRulesMessage.FailedApply(describeFailure(problem)),
          }),
        ),
      ),
    SucceededApply: ($, { categorized }) =>
      $.run(
        Notify.make({
          type: "success",
          title: `Categorized ${plural(categorized, "transaction")} by their rules`,
        }),
      ),
    FailedApply: ($, problem) => $.run(notifyFailure(problem)),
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
