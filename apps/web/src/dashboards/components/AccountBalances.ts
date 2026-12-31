import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { ListAccounts } from "#api/operations";
import { inBook } from "#api/book-data";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { AppRoute } from "#routes";
import { RetryMessage } from "./widget.ts";
import { WidgetResult } from "./widget-result.ts";

export const AccountBalances = Html.component({
  name: "AccountBalances",
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: { accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) } },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { book } = h.reads;
    return WidgetResult(h, {
      result: h.queries.accounts,
      target: null,
      onRetry: RetryMessage.ClickedRetry(),
      children: (accounts) =>
        accounts.length === 0
          ? "No accounts yet."
          : [
              h.ul.class("min-h-0 flex-1 overflow-hidden").children(
                h.li
                  .key("net-worth")
                  .class("flex h-10 items-center gap-3 px-3 text-[13px]")
                  .children(
                    h.span.class("flex-1 font-semibold").children("Net worth"),
                    Money(h, book, {
                      amount: accounts.reduce((sum, { balance }) => sum + balance, 0),
                      class: "font-semibold",
                    }),
                  ),
                accounts.map(({ balance, id, name, onBudget }) =>
                  h.li.key(id).children(
                    h.a
                      .class(
                        "flex h-10 items-center gap-3 rounded-lg border-b px-3 text-[13px] outline-none hover:border-transparent hover:shadow-[inset_0_0_0_1px_var(--border)] focus-visible:ring-2 focus-visible:ring-ring",
                      )
                      .attr("href", AppRoute.Register.href({ params: { account: id } }))
                      .children(
                        h.span.class("min-w-0 flex-1 truncate font-semibold").children(name),
                        h.span
                          .class("text-xs text-muted-foreground max-sm:hidden")
                          .children(onBudget ? "Budget" : "Off budget"),
                        Money(h, book, { amount: balance, class: "w-24 text-end" }),
                      ),
                  ),
                ),
              ),
            ],
    });
  },
});
