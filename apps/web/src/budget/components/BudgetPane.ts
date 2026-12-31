import { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { FigureRecordsList } from "#figures/components/figure-records";
import { Pane } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { RecordEditor } from "#register/components/RecordEditor";
import { AppRoute } from "#routes";
import { QueryBody } from "#shell/components/Page";
import type { BudgetFigure } from "../figure.ts";
import { figureLead, figureNote, figureTitle } from "../figure.ts";
import { BudgetTransactions } from "../queries/BudgetTransactions.ts";
import { budgetPane, BudgetRequestSchema } from "../request.ts";

const BudgetPaneMessage = UiSchema.TaggedEnum({
  OpenedRecord: { row: RegisterRow },
  ClickedBack: {},
});

const registerHref = ({ categories, month }: BudgetFigure) =>
  AppRoute.Register.href({ params: { account: "budgeted" }, search: { categories, month } });

export const BudgetPane = Html.component({
  name: "BudgetPane",
  props: Schema.Struct({ request: BudgetRequestSchema }),
  model: Schema.Null,
  message: BudgetPaneMessage,
  reads: { book: OpenBook },
  queries: {
    records: {
      query: BudgetTransactions,
      args: ({ props, reads }) => {
        const { id, kind, month } = props.request.figure;

        return inBook(
          reads.book,
          kind === "group" ? { group: id, month } : { category: id, month },
        );
      },
    },
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const { figure } = $.props.request;
    const listing = BudgetRequestSchema.Listing({ figure });

    return $.send(
      Pane,
      BudgetPaneMessage.match(message, {
        OpenedRecord: ({ row }) =>
          budgetPane.openOver(BudgetRequestSchema.Showing({ figure, row }), listing),
        ClickedBack: () => budgetPane.open(listing),
      }),
    );
  },
  view: (h) => {
    const { request } = h.props;
    const { book } = h.reads;
    const title = figureTitle(request.figure);

    return BudgetRequestSchema.match(request, {
      Showing: ({ row }) =>
        RecordEditor(h, {
          props: { figure: title, row },
          onEmit: { RequestedBack: () => BudgetPaneMessage.ClickedBack() },
        }),
      Listing: ({ figure }) =>
        PaneFrame(h, {
          props: { title },
          slots: {
            body: QueryBody(h, h.queries.records, (records) =>
              FigureRecordsList(h, {
                book,
                records,
                summary: h.span.children(
                  figureLead(figure),
                  Money(h, book, {
                    amount: records.total,
                    tone: "none",
                    class: "text-foreground",
                  }),
                  figureNote(figure),
                ),
                registerHref: registerHref(figure),
                onOpen: (row) => BudgetPaneMessage.OpenedRecord({ row }),
              }),
            ),
          },
        }),
    });
  },
});
