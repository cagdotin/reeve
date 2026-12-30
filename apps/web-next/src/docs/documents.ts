import type { Markdown } from "effect/ui/html";
import { resolveInDocs } from "./doc-paths.ts";

const ROOT = "../../../../docs/";

const documents = import.meta.glob<Markdown.DocumentEncoded>("../../../../docs/**/*.{md,mdx}", {
  query: "?doc",
  import: "default",
  eager: true,
});

const images = import.meta.glob<string>("../../../../docs/**/*.{svg,png,jpg,jpeg,gif,webp}", {
  query: "?url",
  import: "default",
  eager: true,
});

export const documentOf = (file: string) => documents[`${ROOT}${file}`];

export const docImage = (file: string, src: string) => {
  const target = resolveInDocs(file, src);

  return target === null ? undefined : images[`${ROOT}${target}`];
};
