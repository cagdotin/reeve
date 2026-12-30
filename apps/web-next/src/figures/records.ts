import type { RegisterRow } from "@reeve/contract";
import { Match } from "effect";

export type FlowTone = "in" | "out" | "transfer";

export const flowOf = (row: Pick<RegisterRow, "counterpart">, counted: number): FlowTone => {
  if (row.counterpart.kind === "transfer") {
    return "transfer";
  }

  return counted > 0 ? "in" : "out";
};

export const otherSide = ({ counterpart }: Pick<RegisterRow, "counterpart">): string | null =>
  Match.value(counterpart).pipe(
    Match.discriminatorsExhaustive("kind")({
      transfer: ({ name }) => `Transfer: ${name}`,
      split: ({ count }) => `Split (${count})`,
      uncategorized: () => null,
      category: ({ name }) => name,
      other: ({ name }) => name,
    }),
  );

export const counterpartName = ({
  counterpart,
  splits,
}: Pick<RegisterRow, "counterpart" | "splits">): string =>
  Match.value(counterpart).pipe(
    Match.discriminatorsExhaustive("kind")({
      transfer: ({ name }) => `Transfer: ${name}`,
      split: () => splits.map(({ name }) => name).join(", "),
      uncategorized: () => "Uncategorized",
      category: ({ name }) => name,
      other: ({ name }) => name,
    }),
  );
