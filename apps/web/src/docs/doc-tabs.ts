import { filesOf, TRACKS } from "./contents.ts";
import type { DocTrack } from "./contents.ts";
import { docPath, docSlug } from "./doc-paths.ts";

const pathsOf = (track: DocTrack) => filesOf(track).map((file) => docPath(docSlug(file)));

export const DOCS_ADDRESS = docPath("");

export const docTabs = (path: string) => {
  const open = TRACKS.find((track) => pathsOf(track).includes(path));
  return open === undefined
    ? undefined
    : TRACKS.map(({ home, id, label }) => ({
        key: id,
        label,
        href: docPath(docSlug(home)),
        active: id === open.id,
      }));
};
