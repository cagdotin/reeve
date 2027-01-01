import { currentMonth } from "@reeve/contract/rules";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui/icon";
import { Circle, CircleCheck } from "@reeve/ui/icons";
import { allOfBook, inBook, ofBook } from "#api/book-data";
import { BankStatus, GetBudget, ListAccounts } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { setupSteps } from "../setup-progress.ts";
import { LivePart } from "./live-part.ts";

export const SetupProgress = Html.component({
  name: "SetupProgress",
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: allOfBook },
    bank: { query: BankStatus, args: ofBook },
    budget: {
      query: GetBudget,
      args: ({ reads }) => inBook(reads.book, { month: currentMonth(), count: 1 }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { accounts, bank, budget } = h.queries;
    return LivePart(h, {
      title: "How far you are",
      book: h.reads.book.settings.name,
      children: QueryBody(h, AsyncResult.all({ accounts, bank, budget }), (facts) =>
        h.ul.children(
          setupSteps(facts).map(({ detail, done, id, label, to }) =>
            h.li
              .key(id)
              .class("flex items-center gap-3 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0")
              .children(
                done
                  ? Icon(h, CircleCheck, "size-4 shrink-0 text-success-foreground")
                  : Icon(h, Circle, "size-4 shrink-0 text-muted-foreground opacity-50"),
                h.a
                  .class("min-w-0 flex-1 underline-offset-2 hover:underline")
                  .attr("href", to)
                  .children(label, h.span.class("sr-only").children(done ? " (done)" : "")),
                h.span.class("shrink-0 text-muted-foreground").children(detail),
              ),
          ),
        ),
      ),
    });
  },
});
