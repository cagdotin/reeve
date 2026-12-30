import { Payee } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { scopeInput } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { PageAlert } from "#shell/components/PageAlert";
import { SuggestedMerges as SuggestedMergesQuery } from "../queries/SuggestedMerges.ts";
import { SuggestedGroup } from "./SuggestedGroup.ts";

const SuggestedMergesMessage = UiSchema.TaggedEnum({ ClickedReview: {}, Closed: {} });

export const SuggestedMerges = Html.component({
  name: "SuggestedMerges",
  props: Schema.Struct({ scope: Schema.String, everyone: Schema.Array(Payee) }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SuggestedMergesMessage,
  reads: { book: OpenBook },
  queries: {
    suggested: {
      query: SuggestedMergesQuery,
      args: ({ props, reads }) => inBook(reads.book, scopeInput(props.scope)),
    },
  },
}).make({
  init: () => ({ open: false }),
  update: {
    ClickedReview: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
  },
  view: (h, model) => {
    const { groups } = AsyncResult.getOrElse(h.queries.suggested, () => ({ groups: [] }));

    return h.div.class("contents").children(
      groups.length === 0
        ? null
        : PageAlert(h, {
            key: "suggested-merges",
            variant: "info",
            title: `${plural(groups.length, "group")} of payees look like one`,
            description: "Merge each in one click, and later imports follow.",
            action: Button(h, { variant: "ghost" })
              .on("click", SuggestedMergesMessage.ClickedReview())
              .children("Review"),
          }),
      Dialog(h, {
        key: "review",
        open: model.open,
        class: "max-w-lg",
        panelClass: "grid grid-cols-1 gap-3",
        title: "Payees that look like one",
        description:
          "Their names start alike once numbers and punctuation are left out. Merging moves the transactions and rules to the payee you keep, and later imports under the other names land there too. Keep apart what is not one shop.",
        onClose: SuggestedMergesMessage.Closed(),
        children: [
          groups.length === 0
            ? h.p.class("text-sm text-muted-foreground").children("Nothing left to review.")
            : null,
          ...groups.flatMap(([first, ...rest]) =>
            first === undefined
              ? []
              : [
                  SuggestedGroup(h, {
                    key: [first, ...rest].map(({ id }) => id).join(" "),
                    props: { first, rest, everyone: h.props.everyone },
                  }),
                ],
          ),
        ],
        footer: [
          Button(h, { variant: "ghost" })
            .on("click", SuggestedMergesMessage.Closed())
            .children("Done"),
        ],
      }),
    );
  },
});
