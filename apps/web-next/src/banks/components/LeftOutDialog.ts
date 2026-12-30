import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { isLoaded } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import { DismissedImports } from "../queries/DismissedImports.ts";
import { RestoreDismissedImports } from "../services/RestoreDismissedImports.ts";

const LeftOutDialogMessage = UiSchema.TaggedEnum({
  ClickedRestore: { importedId: Schema.String },
  FailedRestore: FailureSchema.fields,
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
        ).pipe(
          Command.match({
            onSuccess: () => Component.noop,
            onFailure: (problem) => LeftOutDialogMessage.FailedRestore(describeFailure(problem)),
          }),
        ),
      ),
    FailedRestore: ($, problem) => $.run(notifyFailure(problem)),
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
