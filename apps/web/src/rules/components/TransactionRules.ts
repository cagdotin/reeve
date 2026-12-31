import { Rule } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { namesOf } from "../names.ts";
import { RulesBehind } from "../queries/RulesBehind.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { changeText } from "../rule-changes.ts";
import { NoRules, RuleLink, RulesSection } from "./related-rules.ts";

const TransactionRulesMessage = UiSchema.TaggedEnum({
  ClickedAdd: {},
  ClickedRule: { rule: Rule },
});

export const TransactionRulesEvents = UiSchema.TaggedEnum({
  RequestedRule: { rule: Rule },
  RequestedAdd: {},
});

const HEADING = "text-xs font-medium text-muted-foreground";

export const TransactionRules = Html.component({
  name: "TransactionRules",
  props: Schema.Struct({ transaction: Schema.String, account: Schema.String }),
  model: Schema.Null,
  message: TransactionRulesMessage,
  events: TransactionRulesEvents,
  reads: { book: OpenBook },
  queries: {
    ...recordQueries,
    behind: {
      query: RulesBehind,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.transaction },
        query: { account: props.account },
      }),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedAdd: ($) => $.emit(TransactionRulesEvents.RequestedAdd()),
    ClickedRule: ($, { rule }) => $.emit(TransactionRulesEvents.RequestedRule({ rule })),
  },
  view: (h) => {
    const behind = AsyncResult.getOrElse(h.queries.behind, () => null);
    const names = namesOf(recordsOf(h.queries));
    const { book } = h.reads;
    const applied = behind?.applied ?? [];
    const matching = behind?.matching ?? [];
    const others = matching.filter(({ id }) => !applied.some(({ rule }) => rule.id === id));

    const link = (rule: Rule) =>
      RuleLink(h, { book, rule, names, onOpen: TransactionRulesMessage.ClickedRule({ rule }) });

    return RulesSection(h, {
      note:
        behind?.origin === "entered"
          ? "Worked out by running today's rules on the transaction as entered, without its category."
          : "Worked out by running today's rules on the line as the bank sent it.",
      onAdd: TransactionRulesMessage.ClickedAdd(),
      children: [
        behind !== null && applied.length === 0 && others.length === 0
          ? NoRules(h, "No rule applies to this transaction.")
          : null,
        applied.length === 0
          ? null
          : h.div.class("grid gap-2").children(
              h.h4.class(HEADING).children("How it got here"),
              h.ol.class("grid gap-3").children(
                applied.map(({ changes, rule }) =>
                  link(rule).children(
                    h.ul.class("grid gap-0.5 text-xs text-muted-foreground").children(
                      changes.map((change) =>
                        h.li
                          .key(change.field)
                          .class(change.holds ? undefined : "line-through")
                          .children(
                            changeText(change, (amount) => money(book, amount)),
                            change.holds
                              ? null
                              : h.span.class("sr-only").children(" (changed since)"),
                          ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        others.length === 0
          ? null
          : h.div
              .class("grid gap-2")
              .children(
                h.h4
                  .class(HEADING)
                  .children(applied.length === 0 ? "Matches now" : "Also matches now"),
                h.ul.class("grid gap-3").children(others.map(link)),
              ),
      ],
    });
  },
});
