import type { Book, RegisterRow } from "@reeve/contract";
import { Match } from "effect";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { money } from "#books/format";

export const counterpartText = ({ counterpart }: Pick<RegisterRow, "counterpart">) =>
  Match.value(counterpart).pipe(
    Match.discriminatorsExhaustive("kind")({
      category: ({ name }) => name,
      other: ({ name }) => name,
      transfer: ({ name }) => `Transfer: ${name}`,
      split: ({ count }) => `Split (${count})`,
      uncategorized: () => null,
    }),
  );

export const SignedMoney = <M>(h: Html.H<M>, book: Book, amount: number) =>
  h.span
    .class(cn("tabular-nums", amount < 0 && "text-destructive-foreground"))
    .children(money(book, amount));
