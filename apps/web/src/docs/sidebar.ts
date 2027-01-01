import type { TreeBranch } from "#shell/components/NavTree";
import { TRACK_LIST } from "./doc-list.ts";
import type { DocEntry, Track } from "./doc-list.ts";

const pagesOf = (docs: readonly DocEntry[]) =>
  docs.map(({ path, title }) => ({ to: path, label: title }));

export const docTree = ({ id, sections }: Track): readonly TreeBranch[] =>
  sections.map(({ docs, groups, label }) => ({
    id: `${id}/${label}`,
    label,
    pages: pagesOf(docs),
    twigs: groups.map((group) => ({
      id: `${id}/${label}/${group.label}`,
      label: group.label,
      pages: pagesOf(group.docs),
    })),
  }));

export const docGroups = (path: string) =>
  TRACK_LIST.flatMap(({ label: track, sections }) =>
    sections.flatMap(({ docs, groups, label }) =>
      [{ label, docs }, ...groups].map((group) => ({
        id: `${track}/${label}/${group.label}`,
        label: `${track}: ${group.label}`,
        items: pagesOf(group.docs).map((page) => ({ ...page, active: page.to === path })),
      })),
    ),
  );
