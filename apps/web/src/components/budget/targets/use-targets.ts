import type { CategoryTargets } from "@reeve/contract/catalog";
import { useQuery } from "@tanstack/react-query";
import { bookQuery } from "@/lib/api";
import { useBook } from "@/lib/book";

export const useCategoryTargets = (category: string): CategoryTargets | undefined => {
  const { id: book } = useBook();
  const list = useQuery(bookQuery(book, "list_targets", {}));

  return list.data?.find((each) => each.category === category);
};

export const hasTargets = (targets: CategoryTargets | undefined): targets is CategoryTargets =>
  targets !== undefined && targets.targets.length + targets.leftovers.length > 0;
