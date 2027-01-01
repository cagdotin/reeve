import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";
import type { Markdown } from "effect/ui/html";
import { MarkdownParser } from "effect/ui/html";
import { DESTINATIONS } from "#shell/nav";
import { DOCS_HOME, filesOf, TRACKS } from "./contents.ts";
import { docPath, docSlug, resolveDocLink } from "./doc-paths.ts";
import { headingId, headingText } from "./headings.ts";
import { APP_PAGES, BLOCK_ISLANDS, INLINE_ISLANDS } from "./islands.ts";

const ROOT = "../../../../docs/";

const sources = Object.entries(
  import.meta.glob<string>("../../../../docs/**/*.md", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, source]) => ({ file: path.slice(ROOT.length), source }));

const parsed = ({ file, source }: (typeof sources)[number]) =>
  Result.getOrThrowWith(
    MarkdownParser.parseMarkdown(source, { islands: BLOCK_ISLANDS, inlineIslands: INLINE_ISLANDS }),
    ({ message }) => new Error(`${file}: ${message}`),
  );

const headingIds = ({ blocks }: Markdown.Document) =>
  blocks.flatMap((block) => ("level" in block ? [headingId(headingText(block.content))] : []));

const linksOf = (source: string) =>
  [...source.matchAll(/\]\((?<url>[^)\s]+)\)/gu)].map(({ groups }) => groups?.url ?? "");

describe("the documents", () => {
  it("are all in the contents, once", () => {
    assert.deepStrictEqual(
      [DOCS_HOME, ...TRACKS.flatMap(filesOf)].toSorted(),
      sources.map(({ file }) => file).toSorted(),
    );
  });

  it("open with one title, and use only the islands there are", () => {
    assert.deepStrictEqual(
      sources
        .filter(
          (doc) =>
            parsed(doc).blocks.filter((block) => "level" in block && block.level === 1).length !==
            1,
        )
        .map(({ file }) => file),
      [],
    );
  });

  it("link to headings a reader can reach, never to one inside a fold", () => {
    const ids = new Map(
      sources.map((doc) => [docPath(docSlug(doc.file)), headingIds(parsed(doc))] as const),
    );
    const broken = sources.flatMap(({ file, source }) =>
      linksOf(source).filter((url) => {
        const link = resolveDocLink(file, url);
        if (link.kind === "external" || link.kind === "outside" || link.hash === undefined) {
          return false;
        }
        const page = link.kind === "doc" ? link.to : docPath(docSlug(file));
        return ids.get(page)?.includes(link.hash) !== true;
      }),
    );
    assert.deepStrictEqual(broken, []);
  });
});

describe("a link to a page of the app", () => {
  it("leads to a page the app has", () => {
    const pages = new Set(
      DESTINATIONS.flatMap(({ tabs, to }) => [to, ...tabs.map((tab) => tab.to)]),
    );
    assert.deepStrictEqual(
      Object.values(APP_PAGES).filter((page) => !pages.has(page)),
      [],
    );
  });
});
