import { docTabs } from "#docs/doc-tabs";
import { destinationOf } from "./nav.ts";

export const layoutOf = (path: string) => {
  const destination = destinationOf(path);
  const docs = destination?.id === "docs";
  const bare = docs && docTabs(path) === undefined;
  return { bare, docs, layered: destination?.sidebar === true && !bare };
};

interface Folding {
  readonly folded: boolean;
  readonly docsFolded: boolean;
  readonly quiet: boolean;
}

export const foldOf = (path: string, { docsFolded, folded, quiet }: Folding) => {
  const { bare, docs, layered } = layoutOf(path);
  if (docs) {
    const folds = layered && !quiet;
    return { folds, collapsed: bare || (folds && docsFolded) };
  }
  return { folds: !layered, collapsed: folded && !layered };
};

export const bodyClass = (bare: boolean) =>
  bare
    ? "flex min-h-0 flex-1 ps-2 max-md:flex-col max-md:ps-0"
    : "flex min-h-0 flex-1 max-md:flex-col";
