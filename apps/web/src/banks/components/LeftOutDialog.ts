import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { inBook, writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { isLoaded } from "#shell/components/Page";
import { DismissedImports, RestoreDismissedImports } from "#api/operations";

const LeftOutDialogMessage = UiSchema.TaggedEnum({
  ClickedRestore: { importedId: Schema.String },
  Closed: {},
});

export const LeftOutDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const LeftOutDialog = Html.component({
  name: "LeftOutDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    account: Schema.String,
    accountName: Schema.String,
  }),
  model: Schema.Null,
  message: LeftOutDialogMessage,
  events: LeftOutDialogEvents,
  reads: { book: OpenBook },
  queries: {
    lines: {
      query: DismissedImports,
      args: ({ props, reads }) =>
        props.open ? inBook(reads.book, { account: props.account }) : undefined,
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedRestore: ($, { importedId }) =>
      $.run(
        RestoreDismissedImports.make(
          writeTo($.reads.book, { account: $.props.account, importedIds: [importedId] }),
        ).pipe(Command.asNoop),
      ),
    Closed: ($) => $.emit(LeftOutDialogEvents.Closed()),
  },
  view: (h) => {
    const lines = AsyncResult.getOrElse(h.queries.lines, () => []);
    return Dialog(h, {
      key: "left-out",
      open: h.props.open,
      class: "max-w-md",
      title: `Lines left out of ${h.props.accountName}`,
      description: "You deleted or undid these. Fetches skip them until you let them back.",
      onClose: LeftOutDialogMessage.Closed(),
      children: [
        isLoaded(h.queries.lines) && lines.length === 0
          ? h.p.class("text-sm text-muted-foreground").children("Nothing left out.")
          : null,
        ...lines.map(({ amount, date, importedId, payee }) =>
          h.div
            .key(importedId)
            .class("flex items-center gap-3 border-b py-2 text-sm")
            .children(
              h.span.class("shrink-0 text-muted-foreground").children(date),
              h.span.class("min-w-0 flex-1 truncate").children(payee ?? "No payee"),
              h.span.class("shrink-0 tabular-nums").children(money(h.reads.book, amount)),
              Button(h, { variant: "ghost" })
                .on("click", LeftOutDialogMessage.ClickedRestore({ importedId }))
                .children("Let back"),
            ),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", LeftOutDialogMessage.Closed())
          .children("Close"),
      ],
    });
  },
});
