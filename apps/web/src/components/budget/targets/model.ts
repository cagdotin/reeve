import type { LeftoverRule, Target } from "@reeve/contract/targets";

export interface EditorContext {
  readonly month: string;
  readonly schedules: readonly { readonly name: string; readonly completed: boolean }[];
  readonly incomes: readonly { readonly id: string; readonly name: string }[];
}

export const firstOfMonth = (month: string) => `${month}-01`;

export interface Entry {
  readonly key: string;
  readonly target: Target;
}

let nextKey = 0;

export const entry = (target: Target): Entry => ({ key: `target-${(nextKey += 1)}`, target });

export type LeftoverChoice =
  | { readonly kind: "keep" }
  | { readonly kind: "give-back" }
  | { readonly kind: "send"; readonly to: string | null }
  | { readonly kind: "pool-give"; readonly pool: string };

export interface LeftoverForm {
  readonly choice: LeftoverChoice;
  readonly collect: number | null;
  readonly pools: readonly (Extract<LeftoverRule, { kind: "pool-receive" | "pool-cover" }> & {
    readonly key: string;
  })[];
  readonly extra: readonly LeftoverRule[];
}

const isDestination = (
  rule: LeftoverRule,
): rule is Extract<LeftoverRule, { kind: "give-back" | "send" | "pool-give" }> =>
  rule.kind === "give-back" || rule.kind === "send" || rule.kind === "pool-give";

export const leftoverForm = (rules: readonly LeftoverRule[]): LeftoverForm => {
  const destination = rules.find(isDestination);
  const collect = rules.find((rule) => rule.kind === "receive");

  return {
    choice: destination ?? { kind: "keep" },
    collect: collect?.kind === "receive" ? collect.weight : null,
    pools: rules.flatMap((rule) =>
      rule.kind === "pool-receive" || rule.kind === "pool-cover"
        ? [{ ...rule, key: `pool-${(nextKey += 1)}` }]
        : [],
    ),
    extra: rules.filter(
      (rule) =>
        (isDestination(rule) && rule !== destination) ||
        (rule.kind === "receive" && rule !== collect),
    ),
  };
};

export const leftoverRules = (form: LeftoverForm): LeftoverRule[] | null => {
  const rules: LeftoverRule[] = [];
  const { choice } = form;

  if (choice.kind === "send") {
    if (choice.to === null) {
      return null;
    }

    rules.push({ kind: "send", to: choice.to });
  } else if (choice.kind === "pool-give") {
    if (choice.pool.trim() === "") {
      return null;
    }

    rules.push({ kind: "pool-give", pool: choice.pool.trim() });
  } else if (choice.kind === "give-back") {
    rules.push({ kind: "give-back" });
  }

  if (form.collect !== null) {
    rules.push({ kind: "receive", weight: form.collect });
  }

  for (const { key: _key, ...rule } of form.pools) {
    if (rule.pool.trim() === "") {
      return null;
    }

    rules.push({ ...rule, pool: rule.pool.trim() });
  }

  return [...rules, ...form.extra];
};

export const newPoolRule = (): LeftoverForm["pools"][number] => ({
  kind: "pool-receive",
  pool: "",
  weight: 1,
  key: `pool-${(nextKey += 1)}`,
});
