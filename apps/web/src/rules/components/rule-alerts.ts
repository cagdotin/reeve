import type { Book } from "@reeve/contract";
import type { RuleOverview, ScheduledRule } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import { Plus } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { day } from "#books/format";
import { AttentionAlerts } from "#components/attention";
import { sameFilters } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import { PageAlert } from "#shell/components/PageAlert";
import { attentionItems } from "../rules.ts";

export type Listing = "all" | "uncategorized" | "unreadable";

type Suggestion = RuleOverview["suggestions"][number];

interface RuleAlertsOptions<M> {
  readonly book: Book;
  readonly overview: RuleOverview;
  readonly filters: FacetValue;
  readonly listing: Listing | null;
  readonly onFilters: (filters: FacetValue) => M;
  readonly onListing: (listing: Listing | null) => M;
  readonly onDelete: (rule: ScheduledRule) => M;
  readonly onPayee: (payee: string, category: string | null) => M;
}

const usualCategory = ({ categoryName, uncategorized }: Suggestion) =>
  categoryName ?? (uncategorized > 0 ? "Uncategorized" : "Mixed");

const SuggestionRow = <M>(
  h: Html.H<M>,
  payee: Suggestion,
  { book, onPayee }: RuleAlertsOptions<M>,
) =>
  Pressable(h, "row", "gap-3 px-3 py-2 text-sm")
    .key(payee.id)
    .attrs({
      "aria-label": `New rule for ${payee.name}`,
      title: `${payee.unmatched} recent transactions no category rule matches, ${payee.uncategorized} uncategorized, last on ${day(book, payee.lastTransaction)}`,
    })
    .on("click", onPayee(payee.id, payee.category))
    .children(
      h.span.class("min-w-0 flex-1 truncate").children(payee.name),
      h.span
        .class("max-w-[40%] shrink truncate text-muted-foreground")
        .children(usualCategory(payee)),
      h.span.class("w-8 shrink-0 text-right tabular-nums").children(String(payee.unmatched)),
      Icon(h, Plus, "size-3.5 shrink-0 text-muted-foreground"),
    );

const UnreadableRow = <M>(
  h: Html.H<M>,
  rule: ScheduledRule,
  { onDelete }: Pick<RuleAlertsOptions<M>, "onDelete">,
) =>
  h.li
    .key(rule.id)
    .class("flex items-start gap-3 px-3 py-2 text-sm")
    .children(
      h.div
        .class("grid min-w-0 flex-1 gap-1")
        .children(
          h.span.children(rule.unreadable?.reason ?? ""),
          h.code
            .class("text-xs break-all text-muted-foreground")
            .children(JSON.stringify([rule.unreadable?.conditions, rule.unreadable?.actions])),
          rule.unreadable?.runs === true
            ? h.span.class("text-xs text-muted-foreground").children("It still runs as stored.")
            : null,
        ),
      Button(h, { variant: "outline" }).on("click", onDelete(rule)).children("Delete"),
    );

const UnreadableRules = <M>(h: Html.H<M>, options: RuleAlertsOptions<M>) => {
  const { listing, onListing, overview } = options;
  const { unreadable } = overview;
  return h.div.class("contents").children(
    unreadable.length === 0
      ? null
      : PageAlert(h, {
          key: "unreadable",
          variant: "warning",
          title: `reeve cannot read ${unreadable.length} stored ${unreadable.length === 1 ? "rule" : "rules"}`,
          description: "Your other rules work as usual.",
          action: Button(h, { variant: "ghost" })
            .on("click", onListing("unreadable"))
            .children("Review"),
        }),
    Dialog(h, {
      key: "unreadable",
      open: listing === "unreadable",
      class: "max-w-2xl",
      title: "Rules reeve cannot read",
      description:
        "They are stored in a form this reeve does not know. They stay until you delete them.",
      onClose: onListing(null),
      children: [
        h.ul
          .class(surfaceClass("inset", "divide-y"))
          .children(unreadable.map((rule) => UnreadableRow(h, rule, options))),
      ],
      leave: "Close",
    }),
  );
};

export const RuleAlerts = <M>(h: Html.H<M>, options: RuleAlertsOptions<M>) => {
  const { filters, listing, onFilters, onListing, overview } = options;
  const uncategorizedOnly = listing === "uncategorized";
  const worth = overview.suggestionCount;
  return h.div.class("contents").children(
    UnreadableRules(h, options),
    AttentionAlerts(h, {
      items: attentionItems(overview),
      isActive: ({ filters: own }) =>
        own === null ? uncategorizedOnly : sameFilters(filters, own),
      onChoose: ({ filters: own }) => {
        if (own === null) {
          return onListing("uncategorized");
        }
        return onFilters(sameFilters(filters, own) ? {} : own);
      },
    }),
    worth === 0
      ? null
      : PageAlert(h, {
          key: "worth-a-rule",
          variant: "info",
          title: `${worth} ${worth === 1 ? "payee is" : "payees are"} worth a rule`,
          action: Button(h, { variant: "ghost" }).on("click", onListing("all")).children("Review"),
        }),
    Dialog(h, {
      key: "worth-a-rule",
      open: listing === "all" || uncategorizedOnly,
      class: "max-w-2xl",
      title: "Payees worth a rule",
      description: uncategorizedOnly
        ? "Payees with uncategorized transactions and no rule that sets a category."
        : "Payees whose recent transactions no category rule matches. Pick one to write its rule.",
      onClose: onListing(null),
      children: [
        h.div
          .class(surfaceClass("inset", "divide-y"))
          .children(
            overview.suggestions
              .filter(({ uncategorized }) => !uncategorizedOnly || uncategorized > 0)
              .map((payee) => SuggestionRow(h, payee, options)),
          ),
      ],
      leave: "Close",
    }),
  );
};
