import { whenDone } from "#api/operation";
import { BankConnection } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { Button } from "@reeve/ui/button";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { consentLabel, currentMillis, hasUnlinked, isRenewable } from "../consent.ts";
import { approving, LinkStepSchema, mapping } from "../linking.ts";
import { BeginBankLink, RemoveBankConnection } from "#api/operations";

const ConsentRowMessage = UiSchema.TaggedEnum({
  ClickedLink: {},
  ClickedRenew: {},
  SucceededBegin: { url: Schema.String },
  ClickedRemove: {},
});

export const ConsentRowEvents = UiSchema.TaggedEnum({ RequestedStep: { step: LinkStepSchema } });

export const ConsentRow = Html.component({
  name: "ConsentRow",
  props: Schema.Struct({ connection: BankConnection, linked: Schema.Finite }),
  model: Schema.Struct({ now: Schema.Finite }),
  message: ConsentRowMessage,
  events: ConsentRowEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ now: currentMillis() }),
  update: {
    ClickedLink: ($) =>
      $.emit(ConsentRowEvents.RequestedStep({ step: mapping($.props.connection) })),
    ClickedRenew: ($) => {
      const { bank, country } = $.props.connection;
      return $.run(
        BeginBankLink.make(writeTo($.reads.book, { bank, country })).pipe(
          Command.map(whenDone(({ url }) => ConsentRowMessage.SucceededBegin({ url }))),
        ),
      );
    },
    SucceededBegin: ($, { url }) =>
      $.emit(ConsentRowEvents.RequestedStep({ step: approving($.props.connection.bank, url) })),
    ClickedRemove: ($) =>
      $.run(
        RemoveBankConnection.make({
          params: { book: $.reads.book.id, id: $.props.connection.id },
        }).pipe(Command.asNoop),
      ),
  },
  view: (h, { now }) => {
    const { connection, linked } = h.props;
    return h.div.class("flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-6").children(
      h.div
        .class("min-w-0 flex-1")
        .children(
          h.div
            .class("flex items-center gap-2 text-sm font-medium")
            .children(
              h.span.class("truncate").children(connection.bank),
              connection.status === "expired"
                ? Badge(h, { variant: "warning" }).children("Ended")
                : null,
            ),
          h.div.class("text-xs text-muted-foreground").children(consentLabel(connection, now)),
        ),
      h.div.class("flex flex-wrap gap-2").children(
        hasUnlinked(connection, linked)
          ? Button(h, { variant: "outline" })
              .on("click", ConsentRowMessage.ClickedLink())
              .children("Link accounts…")
          : null,
        isRenewable(connection, now)
          ? Button(h, { variant: "outline", disabled: h.isRunning(BeginBankLink) })
              .on("click", ConsentRowMessage.ClickedRenew())
              .children("Renew…")
          : null,
        Button(h, { variant: "ghost", disabled: h.isRunning(RemoveBankConnection) })
          .attr("aria-label", `Remove ${connection.bank}`)
          .on("click", ConsentRowMessage.ClickedRemove())
          .children("Remove"),
      ),
    );
  },
});
