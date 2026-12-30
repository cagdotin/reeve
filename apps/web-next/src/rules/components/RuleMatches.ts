import { RuleActivity } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui-next/button";
import { scopeInput, scopePhrase } from "#accounts/scope";
import { writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { AppRoute } from "#routes";
import { counterpartText, SignedMoney } from "../matched-row.ts";
import { namesOf } from "../names.ts";
import { PreviewRule } from "../queries/PreviewRule.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { registerSearchFor } from "../rules.ts";
import { reachText, ruleSentence } from "../sentence.ts";

const LISTED = 100;

const NOTHING = { rows: [], total: 0 };

const RuleMatchesMessage = UiSchema.TaggedEnum({ ClickedClose: {} });

export const RuleMatches = Html.component({
  name: "RuleMatches",
  props: Schema.Struct({ rule: RuleActivity, scope: Schema.String }),
  model: Schema.Null,
  message: RuleMatchesMessage,
  reads: { book: OpenBook },
  queries: {
    ...recordQueries,
    matches: {
      query: PreviewRule,
      args: ({ props, reads }) =>
        writeTo(reads.book, {
          ...scopeInput(props.scope),
          rule: props.rule.id,
          limit: LISTED,
        }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.send(Pane, PaneMessage.RequestedClose()),
  view: (h) => {
    const { rule, scope } = h.props;
    const { book } = h.reads;
    const { matches } = h.queries;
    const names = namesOf(recordsOf(h.queries));
    const format = (amount: number) => money(book, amount);
    const where = scopePhrase(scope, names.accounts.get(scope));
    const search = registerSearchFor(rule);
    const { rows, total } = AsyncResult.getOrElse(matches, () => NOTHING);
    const failure = AsyncResult.isFailure(matches) ? AsyncResult.error(matches) : Option.none();

    const found = () => {
      if (Option.isSome(failure)) {
        return h.p
          .class("text-sm text-muted-foreground")
          .children(describeFailure(failure.value).message);
      }

      if (AsyncResult.isSuccess(matches) && rows.length === 0) {
        return h.p
          .class("py-6 text-center text-sm text-muted-foreground")
          .children(
            scope === "all"
              ? "Its conditions match no transaction."
              : `Its conditions match no transaction on ${where}.`,
          );
      }

      return h.ul.class("grid text-[13px]").children(
        rows.map((row) =>
          h.li
            .key(row.postingId)
            .class("flex h-8 items-center gap-3 border-b last:border-b-0")
            .children(
              h.span
                .class("w-22 shrink-0 text-xs text-muted-foreground tabular-nums")
                .children(day(book, row.date)),
              h.span.class("min-w-0 flex-1 truncate").children(row.payee ?? ""),
              h.span
                .class("min-w-0 flex-1 truncate text-muted-foreground @max-md:hidden")
                .children(counterpartText(row) ?? "Uncategorized"),
              h.span
                .class("w-24 shrink-0 truncate text-muted-foreground @max-md:hidden")
                .children(row.accountName),
              h.span.class("w-20 shrink-0 text-right").children(SignedMoney(h, book, row.amount)),
            ),
        ),
      );
    };

    return PaneFrame(h, {
      props: { title: "Matching transactions" },
      slots: {
        body: h.div.class("@container grid gap-4").children(
          h.p
            .class("text-sm text-muted-foreground")
            .children(
              `${ruleSentence(rule, names, format)}. ${
                scope === "all"
                  ? "Its conditions match these today, whether or not the rule changed them."
                  : `Its conditions match these on ${where} today, whether or not the rule changed them.`
              }`,
            ),
          h.p.class("text-xs text-muted-foreground").children(reachText(rule, names, format)),
          h.div.children(found()),
          h.div.class("flex flex-wrap justify-end gap-2").children(
            total > rows.length
              ? h.span
                  .class("me-auto self-center text-xs text-muted-foreground tabular-nums")
                  .children(`Newest ${rows.length} of ${total} register rows`)
              : null,
            search === null
              ? null
              : ButtonLink(h, AppRoute.Register.href({ params: { account: scope }, search }), {
                  variant: "outline",
                }).children("Open in register"),
            Button(h, { variant: "ghost" })
              .on("click", RuleMatchesMessage.ClickedClose())
              .children("Close"),
          ),
        ),
        footer: null,
      },
    });
  },
});
