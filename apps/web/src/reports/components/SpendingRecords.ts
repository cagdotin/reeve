import { RegisterRow } from "@reeve/contract";
import { AccountScope } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { monthLabel } from "#components/months";
import { FigureRecordsList } from "#figures/components/figure-records";
import { Pane } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { RecordEditor } from "#register/components/RecordEditor";
import { AppRoute } from "#routes";
import { QueryBody } from "#shell/components/Page";
import { HeldConditions } from "../conditions.ts";
import { SpendingTransactions } from "../queries/SpendingTransactions.ts";
import { spendingPane, SpendingRequestSchema } from "../request.ts";
import { Amount } from "./report-parts.ts";

const SpendingRecordsMessage = UiSchema.TaggedEnum({
  OpenedRecord: { row: RegisterRow },
  ClickedBack: {},
});

export const SpendingRecords = Html.component({
  name: "SpendingRecords",
  props: Schema.Struct({
    request: SpendingRequestSchema,
    conditions: HeldConditions,
    conditionsOp: Schema.Literals(["and", "or"]),
    scope: AccountScope,
  }),
  model: Schema.Null,
  message: SpendingRecordsMessage,
  reads: { book: OpenBook },
  queries: {
    records: {
      query: SpendingTransactions,
      args: ({ props, reads }) => {
        const { conditions, conditionsOp, request, scope } = props;
        const { category, month } = request.figure;

        return writeTo(reads.book, {
          category: category.id,
          month,
          conditions,
          conditionsOp,
          scope,
        });
      },
    },
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const { figure } = $.props.request;
    const listing = SpendingRequestSchema.Listing({ figure });

    return $.send(
      Pane,
      SpendingRecordsMessage.match(message, {
        OpenedRecord: ({ row }) =>
          spendingPane.openOver(SpendingRequestSchema.Showing({ figure, row }), listing),
        ClickedBack: () => spendingPane.open(listing),
      }),
    );
  },
  view: (h) => {
    const { conditions, request } = h.props;
    const { book } = h.reads;
    const { category, month } = request.figure;
    const title = `${category.name} · ${monthLabel(month)}`;

    return SpendingRequestSchema.match(request, {
      Showing: ({ row }) =>
        RecordEditor(h, {
          props: { figure: title, row },
          onEmit: { RequestedBack: () => SpendingRecordsMessage.ClickedBack() },
        }),
      Listing: () =>
        PaneFrame(h, {
          props: { title },
          slots: {
            body: QueryBody(h, h.queries.records, (records) =>
              FigureRecordsList(h, {
                book,
                records,
                summary: h.span.children(
                  `Spent on ${category.name} in ${monthLabel(month)}: `,
                  Amount(h, book, records.total, { tone: "none", class: "text-foreground" }),
                  `, from budget accounts${conditions.length > 0 ? " under the report's filters" : ""}. A split counts only its lines in ${category.name}, and a transfer off the budget counts when it names the category.`,
                ),
                registerHref:
                  conditions.length === 0
                    ? AppRoute.Register.href({
                        params: { account: "budgeted" },
                        search: { categories: [category.id], month },
                      })
                    : null,
                onOpen: (row) => SpendingRecordsMessage.OpenedRecord({ row }),
              }),
            ),
          },
        }),
    });
  },
});
