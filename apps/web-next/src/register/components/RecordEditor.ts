import { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { ListCategories } from "#categories/queries/ListCategories";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { ListPayees } from "#payees/queries/ListPayees";
import { QueryBody } from "#shell/components/Page";
import { DeletionPrompt } from "./DeletionPrompt.ts";
import { EntryEditor } from "./EntryEditor.ts";

const RecordEditorMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  RequestedDelete: {},
  DeletedRecord: {},
});

export const RecordEditorEvents = UiSchema.TaggedEnum({ RequestedBack: {} });

export const RecordEditor = Html.component({
  name: "RecordEditor",
  props: Schema.Struct({ figure: Schema.String, row: RegisterRow }),
  model: Schema.Struct({ deletions: Schema.Finite }),
  message: RecordEditorMessage,
  events: RecordEditorEvents,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    groups: { query: ListCategories, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
    payees: { query: ListPayees, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
}).make({
  init: () => ({ deletions: 0 }),
  update: {
    ClickedBack: ($) => $.emit(RecordEditorEvents.RequestedBack()),
    RequestedDelete: ($) => $.evolve({ deletions: (deletions) => deletions + 1 }),
    DeletedRecord: ($) => $.send(Pane, PaneMessage.CancelledEditor()),
  },
  view: (h, { deletions }) => {
    const { figure, row } = h.props;
    const { book } = h.reads;
    const { accounts, groups, payees } = h.queries;
    const lists = AsyncResult.all({ accounts, groups, payees });

    if (!AsyncResult.isSuccess(lists)) {
      return PaneFrame(h, {
        props: { title: figure },
        slots: { body: QueryBody(h, lists, () => h.span) },
      });
    }

    return h.div.class("contents").children(
      EntryEditor(h, {
        props: { ...lists.value, book, figure, row, account: row.accountId },
        onEmit: {
          RequestedBack: () => RecordEditorMessage.ClickedBack(),
          RequestedDelete: () => RecordEditorMessage.RequestedDelete(),
        },
      }),
      deletions === 0
        ? null
        : DeletionPrompt(h, {
            key: `delete:${deletions}`,
            props: { book, ids: [row.transactionId] },
            onEmit: { Removed: () => RecordEditorMessage.DeletedRecord() },
          }),
    );
  },
});
