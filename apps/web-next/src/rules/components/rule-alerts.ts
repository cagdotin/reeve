import type { Book } from "@reeve/contract";
import type { RuleOverview } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { day } from "#books/format";
import { AttentionAlerts } from "#components/attention";
import { sameFilters } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import { PageAlert } from "#shell/components/PageAlert";
import { attentionItems } from "../rules.ts";

export type Listing = "all" | "uncategorized";

type Suggestion = RuleOverview["suggestions"][number];

export interface RuleAlertsOptions<M> {
  readonly book: Book;
  readonly overview: RuleOverview;
  readonly filters: FacetValue;
  readonly listing: Listing | null;
  readonly onFilters: (filters: FacetValue) => M;
  readonly onListing: (listing: Listing | null) => M;
  readonly onPayee: (payee: string, category: string | null) => M;
}

const usualCategory = ({ categoryName, uncategorized }: Suggestion) =>
  categoryName ?? (uncategorized > 0 ? "Uncategorized" : "Mixed");

const SuggestionRow = <M>(
  h: Html.H<M>,
  payee: Suggestion,
  { book, onPayee }: RuleAlertsOptions<M>,
) =>
  h.button
    .key(payee.id)
    .class(
      "flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-[13px] hover:bg-muted/40",
    )
    .attrs({
      type: "button",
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

export const RuleAlerts = <M>(h: Html.H<M>, options: RuleAlertsOptions<M>) => {
  const { filters, listing, onFilters, onListing, overview } = options;
  const uncategorizedOnly = listing === "uncategorized";
  const worth = overview.suggestionCount;

  return h.div.class("contents").children(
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
      open: listing !== null,
      class: "max-w-2xl",
      title: "Payees worth a rule",
      description: uncategorizedOnly
        ? "Payees with uncategorized transactions and no rule that sets a category."
        : "Payees whose recent transactions no category rule matches. Pick one to write its rule.",
      onClose: onListing(null),
      children: [
        h.div
          .class("divide-y rounded-lg border")
          .children(
            overview.suggestions
              .filter(({ uncategorized }) => !uncategorizedOnly || uncategorized > 0)
              .map((payee) => SuggestionRow(h, payee, options)),
          ),
      ],
      footer: [Button(h, { variant: "ghost" }).on("click", onListing(null)).children("Close")],
    }),
  );
};
