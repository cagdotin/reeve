import type { Book, RegisterRow } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { day } from "#books/format";
import {
  matchingText,
  savingText,
  scopedText,
  transactions,
  unfilledCondition,
} from "../editing.ts";
import type { RuleFields } from "../editing.ts";
import { counterpartText, SignedMoney } from "../matched-row.ts";

export const PREVIEWED = 6;

export interface PreviewedRule {
  readonly rows: readonly RegisterRow[];
  readonly transactions: number;
  readonly recategorizes?: number;
}

export interface MatchPreviewOptions {
  readonly book: Book;
  readonly conditions: RuleFields["conditions"];
  readonly preview: PreviewedRule | null;
  readonly error: string | null;
  readonly here: { readonly count: number; readonly where: string } | null;
  readonly category: string;
  readonly deletes: boolean;
  readonly similar: boolean;
}

const MatchedRow = <M>(h: Html.H<M>, book: Book, row: RegisterRow) =>
  h.li
    .key(row.postingId)
    .class("grid gap-px border-t py-1.5")
    .children(
      h.span
        .class("flex items-baseline gap-2")
        .children(
          h.span.class("min-w-0 flex-1 truncate text-[13px]").children(row.payee ?? "No payee"),
          SignedMoney(h, book, row.amount),
        ),
      h.span
        .class("truncate text-muted-foreground")
        .children(`${day(book, row.date)}, ${counterpartText(row) ?? "uncategorized"}`),
    );

export const MatchPreview = <M>(h: Html.H<M>, options: MatchPreviewOptions) => {
  const { book, category, conditions, deletes, error, here, preview, similar } = options;
  const total = preview?.transactions ?? null;
  const hint = unfilledCondition(conditions);

  const saving =
    preview?.recategorizes === undefined
      ? null
      : savingText({ total: preview.transactions, recategorizes: preview.recategorizes }, category);

  const headline = () => {
    if (error !== null) {
      return h.p.class("text-muted-foreground").children(error);
    }

    return total === null ? null : h.p.children(matchingText(total));
  };

  return h.aside
    .class("grid content-start gap-2")
    .attrs({ "aria-label": "What this rule matches", "aria-live": "polite" })
    .children(
      h.div
        .class("grid gap-1 text-[13px]")
        .children(
          headline(),
          here === null || total === null || total === 0
            ? null
            : h.p
                .class("text-muted-foreground")
                .children(scopedText({ count: here.count, total }, here.where)),
          hint === null ? null : h.p.class("text-xs text-muted-foreground").children(hint),
          saving === null ? null : h.p.class("font-medium").children(saving),
          deletes && total !== null && total > 0
            ? h.p
                .class("text-destructive-foreground")
                .children(`Save and apply would delete ${transactions(total)}.`)
            : null,
          similar
            ? h.p
                .class("text-warning-foreground")
                .children("Another rule has these same conditions.")
            : null,
        ),
      preview === null || preview.rows.length === 0
        ? null
        : h.ul
            .class("grid text-xs")
            .children(preview.rows.slice(0, PREVIEWED).map((row) => MatchedRow(h, book, row))),
      h.p
        .class("mt-auto border-t pt-2 text-xs text-muted-foreground")
        .children(
          "A rule changes new and imported transactions. Existing ones change only as said here, or with Save and apply.",
        ),
    );
};
