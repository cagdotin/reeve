import { CategoryGroup } from "@reeve/contract";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui-next/icon";
import { WandSparkles } from "@reeve/ui-next/icons";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { ListRules } from "#rules/queries/ListRules";
import { categoryRuleCount, groupRuleCount, rulesLine } from "../rule-counts.ts";

export const RuleCount = Html.component({
  name: "RuleCount",
  props: Schema.Struct({ of: Schema.Union([Schema.String, CategoryGroup]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    rules: { query: ListRules, args: ({ reads }) => inBook(reads.book, {}) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { of } = h.props;

    return Option.match(AsyncResult.value(h.queries.rules), {
      onNone: () => h.p.attr("hidden", ""),
      onSome: (rules) =>
        h.p
          .class("mt-2 flex items-center gap-1.5 text-xs text-muted-foreground")
          .children(
            Icon(h, WandSparkles, "size-3.5 shrink-0"),
            rulesLine(
              Schema.is(Schema.String)(of)
                ? categoryRuleCount(rules, of)
                : groupRuleCount(rules, of),
            ),
          ),
    });
  },
});
