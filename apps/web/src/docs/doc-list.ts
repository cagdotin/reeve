import { DOCS_HOME, TRACKS } from "./contents.ts";
import type { DocTrack } from "./contents.ts";
import { docPath, docSlug } from "./doc-paths.ts";

const ROOT = "../../../../docs/";

const titles = import.meta.glob<string>("../../../../docs/**/*.md", {
  query: "?doc-title",
  import: "default",
  eager: true,
});

export interface DocEntry {
  readonly file: string;
  readonly path: string;
  readonly title: string;
}

interface DocGroup {
  readonly label: string;
  readonly docs: readonly DocEntry[];
}

interface DocSection extends DocGroup {
  readonly groups: readonly DocGroup[];
}

export interface Track extends Pick<DocTrack, "id" | "label"> {
  readonly path: string;
  readonly sections: readonly DocSection[];
}

const entryOf = (file: string): DocEntry => ({
  file,
  path: docPath(docSlug(file)),
  title: titles[`${ROOT}${file}`] ?? file,
});

export const TRACK_LIST: readonly Track[] = TRACKS.map(({ home, id, label, sections }) => ({
  id,
  label,
  path: entryOf(home).path,
  sections: sections.map((section) => ({
    label: section.label,
    docs: section.files.map(entryOf),
    groups: (section.groups ?? []).map(({ files, label: name }) => ({
      label: name,
      docs: files.map(entryOf),
    })),
  })),
}));

const docsOf = ({ sections }: Track) =>
  sections.flatMap(({ docs, groups }) => [...docs, ...groups.flatMap((group) => group.docs)]);

export const DOCS: readonly DocEntry[] = [entryOf(DOCS_HOME), ...TRACK_LIST.flatMap(docsOf)];

interface DocPlace {
  readonly track: Track;
  readonly previous: DocEntry | undefined;
  readonly next: DocEntry | undefined;
}

const placeIn = (track: Track, path: string): DocPlace | undefined => {
  const docs = docsOf(track);
  const index = docs.findIndex((doc) => doc.path === path);
  return index === -1 ? undefined : { track, previous: docs[index - 1], next: docs[index + 1] };
};

export const placeOf = (path: string): DocPlace | undefined =>
  TRACK_LIST.map((track) => placeIn(track, path)).find((place) => place !== undefined);
