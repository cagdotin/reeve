import type { CategoryTargets } from "@reeve/contract/catalog";
import { kindOf } from "@reeve/contract/targets";
import type { TargetKind } from "@reeve/contract/targets";

export const targetsOf = (
  all: readonly CategoryTargets[],
  category: string,
): CategoryTargets | null => {
  const own = all.find((each) => each.category === category);

  return own !== undefined && own.targets.length + own.leftovers.length > 0 ? own : null;
};

export type TargetMark = TargetKind | "leftovers";

export const marksOf = ({
  leftovers,
  targets,
}: Pick<CategoryTargets, "leftovers" | "targets">): readonly TargetMark[] => [
  ...new Set(targets.map(kindOf)),
  ...(leftovers.length > 0 ? (["leftovers"] as const) : []),
];
