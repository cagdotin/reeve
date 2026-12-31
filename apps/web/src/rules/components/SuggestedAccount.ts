import { AccountSuggestion } from "@reeve/contract/catalog";
import { Match, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { surfaceClass } from "@reeve/ui/surface";
import { writeTo } from "#api/book-data";
import { AcceptAccountSuggestion, DismissAccountSuggestion } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";

const SuggestedAccountMessage = UiSchema.TaggedEnum({
  ClickedDismiss: {},
  ClickedAccept: {},
});

const offerOf = (suggestion: AccountSuggestion) => {
  const lines = plural(suggestion.lines, "line");
  return Match.value(suggestion).pipe(
    Match.discriminatorsExhaustive("kind")({
      transfer: ({ account }) => ({
        about: `Your account ${account.name}: ${lines} from it can become transfers.`,
        accept: `Make transfers to ${account.name}`,
      }),
      payee: ({ payee }) => ({
        about: `Every one of ${lines} from it went to ${payee.name}.`,
        accept: `Rule: always ${payee.name}`,
      }),
    }),
  );
};

export const SuggestedAccount = Html.component({
  name: "SuggestedAccount",
  props: Schema.Struct({ suggestion: AccountSuggestion }),
  model: Schema.Null,
  message: SuggestedAccountMessage,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: ($, message) => {
    const { accountNumber } = $.props.suggestion;
    const input = writeTo($.reads.book, { accountNumber });
    return SuggestedAccountMessage.match(message, {
      ClickedDismiss: () => $.run(DismissAccountSuggestion.make(input).pipe(Command.asNoop)),
      ClickedAccept: () => $.run(AcceptAccountSuggestion.make(input).pipe(Command.asNoop)),
    });
  },
  view: (h) => {
    const { suggestion } = h.props;
    const { about, accept } = offerOf(suggestion);
    return h.section
      .class(surfaceClass("inset", "grid grid-cols-1 gap-2 p-3"))
      .attr("aria-label", `Account ${suggestion.accountNumber}`)
      .children(
        h.div
          .class("grid gap-0.5")
          .children(
            h.span.class("font-mono text-sm break-all").children(suggestion.accountNumber),
            h.span.class("text-sm text-muted-foreground").children(about),
          ),
        h.div.class("flex flex-wrap justify-end gap-2").children(
          Button(h, { variant: "ghost", loading: h.isRunning(DismissAccountSuggestion) })
            .on("click", SuggestedAccountMessage.ClickedDismiss())
            .children("Dismiss"),
          Button(h, { variant: "outline", loading: h.isRunning(AcceptAccountSuggestion) })
            .on("click", SuggestedAccountMessage.ClickedAccept())
            .children(accept),
        ),
      );
  },
});
