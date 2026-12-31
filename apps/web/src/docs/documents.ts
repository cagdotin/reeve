import type { Markdown } from "effect/ui/html";

const documents = import.meta.glob<Markdown.DocumentEncoded>("../../../../docs/**/*.md", {
  query: "?doc",
  import: "default",
  eager: true,
});

export const documentOf = (file: string) => documents[`../../../../docs/${file}`];
