import type { MDXComponents } from "mdx/types";
import type { ComponentType } from "react";
import { docPath, docSlug, resolveInDocs } from "./doc-paths.ts";
import { present } from "./present.ts";

const ROOT = "../../../../docs/";

const sources = import.meta.glob<string>("../../../../docs/**/*.{md,mdx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

const compiled = import.meta.glob<{ default: ComponentType<{ components: MDXComponents }> }>(
  "../../../../docs/**/*.mdx",
  { eager: true },
);

const images = import.meta.glob<string>("../../../../docs/**/*.{svg,png,jpg,jpeg,gif,webp}", {
  query: "?url",
  import: "default",
  eager: true,
});

export interface Doc {
  readonly file: string;
  readonly slug: string;
  readonly path: string;
  readonly title: string;
  readonly source: string;
  readonly Content: ComponentType<{ components: MDXComponents }> | undefined;
}

const titleOf = (source: string, file: string) =>
  /^#\s+(?<title>.+)$/mu.exec(source)?.groups?.title?.replaceAll(/[`*_]/gu, "") ??
  file.replace(/\.mdx?$/u, "");

const isReadme = (file: string) => /(?:^|\/)README\.mdx?$/u.test(file);

const sortKey = (doc: { readonly file: string }) => doc.file.replace(/README\.mdx?$/u, "\0");

export const docLabel = (doc: Doc, inSection: boolean) =>
  inSection && isReadme(doc.file) ? "Overview" : doc.title;

export const DOCS: readonly Doc[] = Object.entries(sources)
  .map(([key, source]) => {
    const file = key.slice(ROOT.length);
    const slug = docSlug(file);

    return {
      file,
      slug,
      path: docPath(slug),
      title: titleOf(source, file),
      source,
      Content: compiled[key]?.default,
    };
  })
  .toSorted((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));

export const docBySlug = (slug: string) =>
  DOCS.find((doc) => doc.slug === slug.replace(/\/$/u, ""));

export const docImage = (file: string, src: string) => {
  const target = resolveInDocs(file, src);

  return target === null ? undefined : images[`${ROOT}${target}`];
};

export interface DocSection {
  readonly label: string;
  readonly docs: readonly Doc[];
}

const folderOf = (doc: Doc) => doc.file.split("/").slice(0, -1).join("/");

export const docTree = (() => {
  const folders = Map.groupBy(DOCS, folderOf);
  const top: Doc[] = [];
  const sections: DocSection[] = [];

  for (const [folder, docs] of folders) {
    if (folder === "" || docs.length === 1) {
      top.push(...docs);
    } else {
      sections.push({ label: present(docs[0]).title, docs });
    }
  }

  return { top, sections };
})();
