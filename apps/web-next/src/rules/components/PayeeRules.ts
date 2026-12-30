import { Rule } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { namesOf } from "../names.ts";
import { ListRules } from "../queries/ListRules.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { NoRules, RuleLink, RulesSection } from "./related-rules.ts";

const PayeeRulesMessage = UiSchema.TaggedEnum({ ClickedAdd: {}, ClickedRule: { rule: Rule } });

export const PayeeRulesEvents = UiSchema.TaggedEnum({
  RequestedRule: { rule: Rule },
  RequestedAdd: {},
});

export const PayeeRules = Html.component({
  name: "PayeeRules",
  props: Schema.Struct({ payee: Schema.String, learns: Schema.Boolean }),
  model: Schema.Null,
  message: PayeeRulesMessage,
  events: PayeeRulesEvents,
  reads: { book: OpenBook },
  queries: {
    ...recordQueries,
    rules: {
      query: ListRules,
      args: ({ props, reads }) => inBook(reads.book, { payee: props.payee }),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedAdd: ($) => $.emit(PayeeRulesEvents.RequestedAdd()),
    ClickedRule: ($, { rule }) => $.emit(PayeeRulesEvents.RequestedRule({ rule })),
  },
  view: (h) => {
    const rules = AsyncResult.getOrElse(h.queries.rules, () => null);
    const names = namesOf(recordsOf(h.queries));

    return RulesSection(h, {
      note: h.props.learns
        ? "Adding a category rule here turns off learning for this payee, so the rule stays as you wrote it."
        : "The rules that name this payee, in the order they run.",
      onAdd: PayeeRulesMessage.ClickedAdd(),
      children: [
        rules?.length === 0 ? NoRules(h, "No rule names this payee.") : null,
        h.ul.class("grid gap-3 empty:hidden").children(
          (rules ?? []).map((rule) =>
            RuleLink(h, {
              book: h.reads.book,
              rule,
              names,
              onOpen: PayeeRulesMessage.ClickedRule({ rule }),
            }),
          ),
        ),
      ],
    });
  },
});
