import { Rule } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { PaneSection } from "#pane/form";
import { ListPayees } from "#payees/queries/ListPayees";
import { namesOf } from "../names.ts";
import { ListRules } from "../queries/ListRules.ts";
import { ruleSentence } from "../sentence.ts";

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
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    payees: { query: ListPayees, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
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

    const names = namesOf({
      accounts: AsyncResult.getOrElse(h.queries.accounts, () => []),
      groups: AsyncResult.getOrElse(h.queries.categories, () => []),
      payees: AsyncResult.getOrElse(h.queries.payees, () => []),
    });

    return PaneSection(h, {
      title: "Rules",
      action: Button(h, { variant: "outline" })
        .on("click", PayeeRulesMessage.ClickedAdd())
        .children(Icon(h, Plus), "Add a rule"),
      children: [
        rules?.length === 0
          ? h.p.class("text-sm text-muted-foreground").children("No rule names this payee.")
          : null,
        h.ul.class("grid gap-3 empty:hidden").children(
          (rules ?? []).map((rule) =>
            h.li
              .key(rule.id)
              .class("grid gap-1")
              .children(
                h.button
                  .class(
                    "text-start text-sm underline-offset-2 hover:underline focus-visible:underline",
                  )
                  .attr("type", "button")
                  .on("click", PayeeRulesMessage.ClickedRule({ rule }))
                  .children(ruleSentence(rule, names, (amount) => money(h.reads.book, amount))),
              ),
          ),
        ),
        h.p
          .class("text-xs text-muted-foreground")
          .children(
            h.props.learns
              ? "Adding a category rule here turns off learning for this payee, so the rule stays as you wrote it."
              : "The rules that name this payee, in the order they run.",
          ),
      ],
    });
  },
});
