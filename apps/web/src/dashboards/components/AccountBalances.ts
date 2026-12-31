import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { allOfBook } from "#api/book-data";
import { ListAccounts } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { AppRoute } from "#routes";
import { RetryMessage } from "./widget.ts";
import { WidgetResult } from "./widget-result.ts";
import { PRESSED_NAME, ROW_LINE, ROW_NAME, WidgetRow, WidgetRows } from "./widget-rows.ts";

export const AccountBalances = Html.component({
  name: "AccountBalances",
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: { accounts: { query: ListAccounts, args: allOfBook } },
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
              WidgetRows(h).children(
                WidgetRow(h, "net-worth").children(
                  h.div.class(cn(ROW_LINE, "font-semibold")).children(
                    h.span.class(ROW_NAME).children("Net worth"),
                    Money(h, book, {
                      amount: accounts.reduce((sum, { balance }) => sum + balance, 0),
                    }),
                  ),
                ),
                accounts.map(({ balance, id, name, onBudget }) =>
                  WidgetRow(h, id).children(
                    h.a
                      .class(
                        cn(
                          ROW_LINE,
                          "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                        ),
                      )
                      .attr("href", AppRoute.Register.href({ params: { account: id } }))
                      .children(
                        h.span.class(cn(PRESSED_NAME, "font-semibold")).children(name),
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
