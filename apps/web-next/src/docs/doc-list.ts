import { docPath, docSlug } from "./doc-paths.ts";

const ROOT = "../../../../docs/";

const titles = import.meta.glob<string>("../../../../docs/**/*.{md,mdx}", {
  query: "?doc-title",
  import: "default",
  eager: true,
});

export interface DocEntry {
  readonly file: string;
  readonly path: string;
  readonly title: string;
}

const isReadme = (file: string) => /(?:^|\/)README\.mdx?$/u.test(file);

const sortKey = ({ file }: { readonly file: string }) => file.replace(/README\.mdx?$/u, "\0");

export const DOCS: readonly DocEntry[] = Object.entries(titles)
  .map(([key, title]) => {
    const file = key.slice(ROOT.length);

    return { file, path: docPath(docSlug(file)), title };
  })
  .toSorted((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));

export interface DocSection {
  readonly label: string;
  readonly docs: readonly DocEntry[];
}

const folderOf = ({ file }: DocEntry) => file.split("/").slice(0, -1).join("/");

export const docLabel = (doc: DocEntry, inSection: boolean) =>
  inSection && isReadme(doc.file) ? "Overview" : doc.title;

const isSection = ([folder, docs]: readonly [string, readonly DocEntry[]]) =>
  folder !== "" && docs.length > 1;

const folders = [...Map.groupBy(DOCS, folderOf)];

export const DOC_TREE = {
  top: folders.filter((folder) => !isSection(folder)).flatMap(([, docs]) => docs),
  sections: folders.flatMap((folder): readonly DocSection[] => {
    const [name, docs] = folder;

    return isSection(folder) ? [{ label: docs[0]?.title ?? name, docs }] : [];
  }),
};

export const DOC_GROUPS = [
  { id: "top", label: undefined, docs: DOC_TREE.top, inSection: false },
  ...DOC_TREE.sections.map(({ docs, label }) => ({ id: label, label, docs, inSection: true })),
];
