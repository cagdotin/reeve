import type { Payee, PayeeActivity } from "@reeve/contract";

export interface PayeeDraft {
  readonly name: string;
  readonly description: string;
  readonly learn: boolean;
  readonly follow: boolean;
}

export const draftOf = (payee: PayeeActivity | null): PayeeDraft => ({
  name: payee?.name ?? "",
  description: payee?.description ?? "",
  learn: payee?.learnCategories ?? true,
  follow: true,
});

export const isEdited = (draft: PayeeDraft, payee: PayeeActivity | null) => {
  const opened = draftOf(payee);

  return (
    draft.name !== opened.name ||
    draft.description !== opened.description ||
    draft.learn !== opened.learn
  );
};

export const namesake = (
  everyone: readonly Payee[],
  payee: PayeeActivity | null,
  name: string,
): Payee | undefined => {
  const wanted = name.trim().toLowerCase();

  return everyone.find((each) => each.id !== payee?.id && each.name.toLowerCase() === wanted);
};

export type SavePlan =
  | { readonly kind: "refuse"; readonly reason: string }
  | { readonly kind: "create"; readonly name: string; readonly description: string }
  | {
      readonly kind: "update";
      readonly id: string;
      readonly name: string;
      readonly description: string;
      readonly learnCategories: boolean;
      readonly renameImports: boolean;
    }
  | {
      readonly kind: "merge";
      readonly target: string;
      readonly merge: string;
      readonly renameImports: boolean;
    };

export interface SaveInput {
  readonly draft: PayeeDraft;
  readonly payee: PayeeActivity | null;
  readonly everyone: readonly Payee[];
  readonly merging: boolean;
}

export const planSave = ({ draft, everyone, merging, payee }: SaveInput): SavePlan => {
  const name = draft.name.trim();
  const taken = namesake(everyone, payee, name);

  if (name === "") {
    return { kind: "refuse", reason: "A payee needs a name." };
  }

  if (payee === null) {
    return taken === undefined
      ? { kind: "create", name, description: draft.description }
      : { kind: "refuse", reason: `There is already a payee named ${taken.name}.` };
  }

  if (taken === undefined) {
    return {
      kind: "update",
      id: payee.id,
      name,
      description: draft.description,
      learnCategories: draft.learn,
      renameImports: name !== payee.name && draft.follow,
    };
  }

  return merging
    ? { kind: "merge", target: taken.id, merge: payee.id, renameImports: draft.follow }
    : {
        kind: "refuse",
        reason: `Merging into ${taken.name} takes its own button in the form.`,
      };
};
