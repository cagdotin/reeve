import { dimensionOf } from "@reeve/contract/receipts";
import type { Unit } from "@reeve/contract/receipts";

export const parentsOf = (
  products: readonly { readonly id: string; readonly parentId: string | null }[],
  id: string,
): ReadonlySet<string> => {
  const parents = new Map(products.map((each) => [each.id, each.parentId]));
  const above = new Set<string>();

  for (
    let at = parents.get(id) ?? null;
    at !== null && !above.has(at);
    at = parents.get(at) ?? null
  ) {
    above.add(at);
  }

  return above;
};

export const withKinds = (
  products: readonly { readonly id: string; readonly parentId: string | null }[],
  id: string,
): ReadonlySet<string> => {
  const ids = new Set([id]);
  const children = Map.groupBy(products, (each) => each.parentId);

  const visit = (at: string) => {
    for (const child of children.get(at) ?? []) {
      if (!ids.has(child.id)) {
        ids.add(child.id);
        visit(child.id);
      }
    }
  };

  visit(id);

  return ids;
};

export const mergeClash = (units: readonly Unit[], target: Unit) =>
  units.some((unit) => dimensionOf(unit) !== dimensionOf(target));
