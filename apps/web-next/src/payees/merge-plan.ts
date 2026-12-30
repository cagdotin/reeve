import type { Payee } from "@reeve/contract";

export interface MergePlan {
  readonly target: Payee;
  readonly merge: readonly string[];
  readonly rename: string | null;
  readonly outside: boolean;
}

export interface MergeChoice {
  readonly included: readonly Payee[];
  readonly kept: Payee;
  readonly everyone: readonly Payee[];
  readonly text: string;
}

export const planMerge = ({ everyone, included, kept, text }: MergeChoice): MergePlan => {
  const name = text.trim();
  const existing = everyone.find((payee) => payee.name.toLowerCase() === name.toLowerCase());
  const target = existing ?? kept;

  return {
    target,
    merge: included.flatMap(({ id }) => (id === target.id ? [] : [id])),
    rename: existing === undefined && name !== "" ? name : null,
    outside: existing !== undefined && !included.some(({ id }) => id === existing.id),
  };
};

export const describeMerge = ({ outside, rename, target }: MergePlan, kept: Payee): string => {
  if (outside) {
    return `All of them join ${target.name}, a payee you already have.`;
  }

  return rename === null || rename === kept.name
    ? "Pick any payee, or type a new name."
    : `${kept.name} is renamed ${rename}.`;
};
