import { Schema } from "effect";
import { Html, Markdown } from "effect/ui/html";
import { partsOf } from "../headings.ts";
import { BLOCK_ISLANDS, INLINE_ISLANDS } from "../islands.ts";
import { AddAccount } from "./AddAccount.ts";
import { BankKey } from "./BankKey.ts";
import { BankLinks } from "./BankLinks.ts";
import { aside, go, key, links, more, path, paths, step, steps } from "./doc-islands.ts";
import { docViews } from "./doc-views.ts";
import { NameBook } from "./NameBook.ts";
import { SetupProgress } from "./SetupProgress.ts";
import { StarterCategories } from "./StarterCategories.ts";

const DocArticleDefinition = Html.component({
  name: "DocArticle",
  props: Schema.Struct({ file: Schema.String, document: Markdown.Document }),
  model: Schema.Null,
  message: Schema.Never,
});

const drawn = DocArticleDefinition.fragment((h, document: Markdown.Document) =>
  Markdown.viewBlocks(h, document, {
    views: docViews(h.props.file),
    islands: Markdown.islandsFor(BLOCK_ISLANDS, {
      More: (_h, { title }, content, index) => more(h, title, index, content),
      Steps: (_h, _attributes, content) => steps(h, content),
      Step: (_h, { title }, content) => step(h, title, content),
      Note: (_h, _attributes, content) => aside(h, "note", content),
      Careful: (_h, _attributes, content) => aside(h, "careful", content),
      Links: (_h, _attributes, content) => links(h, content),
      Paths: (_h, _attributes, content) => paths(h, content),
      Path: (_h, { track }, content) => path(h, track, content),
      SetupProgress: (_h, _attributes, _content, index) =>
        SetupProgress(h, { key: `setup-progress-${index}` }),
      NameBook: (_h, _attributes, _content, index) => NameBook(h, { key: `name-book-${index}` }),
      StarterCategories: (_h, _attributes, _content, index) =>
        StarterCategories(h, { key: `starter-categories-${index}` }),
      AddAccount: (_h, _attributes, _content, index) =>
        AddAccount(h, { key: `add-account-${index}` }),
      BankKey: (_h, _attributes, _content, index) => BankKey(h, { key: `bank-key-${index}` }),
      BankLinks: (_h, _attributes, _content, index) => BankLinks(h, { key: `bank-links-${index}` }),
    }),
    inlineIslands: Markdown.islandsFor(INLINE_ISLANDS, {
      Go: (_h, { page }, content) => go(h, page, content),
      Key: (_h, { name }) => key(h, name),
    }),
  }),
);

export const DocArticle = DocArticleDefinition.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { body, lede } = partsOf(h.props.document);
    return h.article
      .class("text-md leading-7 text-foreground")
      .children(
        h.div
          .class("text-lg leading-7 text-pretty text-muted-foreground empty:hidden [&>p]:my-0")
          .children(drawn(h, lede)),
        h.div.children(drawn(h, body)),
      );
  },
});
