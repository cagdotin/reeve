import { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui-next/badge";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { Ident, PaneFacts, PaneSection } from "#pane/form";
import { GetTransaction } from "../queries/GetTransaction.ts";

const isGiven = (text: string | null | undefined): text is string =>
  text !== null && text !== undefined && text !== "";

export const EntryDetails = Html.component({
  name: "EntryDetails",
  props: Schema.Struct({ row: RegisterRow }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    transaction: {
      query: GetTransaction,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.row.transactionId },
      }),
    },
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { row } = h.props;
    const transaction = AsyncResult.getOrElse(h.queries.transaction, () => null);
    const groups = AsyncResult.getOrElse(h.queries.categories, () => []);
    const own = transaction?.postings.find(({ id }) => id === row.postingId);

    const names = new Map(
      [
        ...AsyncResult.getOrElse(h.queries.accounts, () => []),
        ...groups.flatMap(({ categories }) => categories),
      ].map(({ id, name }) => [id, name]),
    );

    const status = [
      ...(row.reconciled ? ["Reconciled"] : []),
      ...(row.scheduleId === null ? [] : ["Scheduled"]),
    ];

    const idents = [
      { term: "Bank's payee", ident: transaction?.importedPayee },
      { term: "Bank's id", ident: own?.importedId },
      { term: "Transaction", ident: row.transactionId },
    ];

    return PaneSection(h, {
      title: "Details",
      children: [
        PaneFacts(h, [
          ...(status.length === 0
            ? []
            : [
                {
                  term: "Status",
                  value: h.span
                    .class("flex flex-wrap gap-1")
                    .children(
                      status.map((name) =>
                        Badge(h, { variant: "outline" }).key(name).children(name),
                      ),
                    ),
                },
              ]),
          ...idents.flatMap(({ ident, term }) =>
            isGiven(ident) ? [{ term, value: Ident(h, ident) }] : [],
          ),
        ]),
        transaction === null
          ? null
          : h.table.class("w-full text-[13px]").children(
              h.caption
                .class("pb-1.5 text-start text-xs text-muted-foreground")
                .children("Postings"),
              h.tbody(
                transaction.postings.map(({ accountId, amount, id, memo }) =>
                  h.tr
                    .key(id)
                    .class("border-t")
                    .children(
                      h.td
                        .class("py-1.5 pe-2")
                        .children(
                          names.get(accountId) ?? accountId,
                          isGiven(memo)
                            ? h.span.class("block text-xs text-muted-foreground").children(memo)
                            : null,
                        ),
                      h.td
                        .class("py-1.5 text-end tabular-nums")
                        .children(money(h.reads.book, amount)),
                    ),
                ),
              ),
            ),
      ],
    });
  },
});
