import type { RuleActivity } from "@reeve/contract/catalog";

export interface RuleDeletion {
  readonly title: string;
  readonly ids: readonly string[];
  readonly only: RuleActivity | null;
  readonly consequence: string;
}

const consequenceOf = (free: number, kept: number) => {
  const one = free === 1;

  const losing =
    free === 0
      ? []
      : [
          `New and imported transactions stop getting ${one ? "its" : "their"} changes. Transactions ${one ? "it" : "they"} already changed stay as they are. You can undo this.`,
        ];

  const staying =
    kept === 0
      ? []
      : [
          `${kept} ${kept === 1 ? "belongs" : "belong"} to a schedule and ${kept === 1 ? "stays" : "stay"}: deleting the schedule deletes its rule.`,
        ];

  return [...losing, ...staying].join(" ");
};

const titleOf = (free: number) => {
  if (free === 0) {
    return "These rules stay";
  }

  return free === 1 ? "Delete this rule?" : `Delete ${free} rules?`;
};

export const deletionOf = (rules: readonly RuleActivity[]): RuleDeletion => {
  const free = rules.filter(({ schedule }) => schedule === null);
  const [first] = free;

  return {
    title: titleOf(free.length),
    ids: free.map(({ id }) => id),
    only: first !== undefined && free.length === 1 ? first : null,
    consequence: consequenceOf(free.length, rules.length - free.length),
  };
};
