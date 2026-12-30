import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { BankStatus } from "#accounts/queries/BankStatus";
import { OpenBook } from "#books/components/OpenBook";
import { ListBooks } from "#books/queries/ListBooks";
import { SETTINGS_IDS } from "#routes";
import { SectionTitle } from "#shell/components/SectionTitle";
import { Theme } from "#theme/components/Theme";
import { standingOf } from "../standings.ts";
import {
  BankCardObject,
  BookObject,
  PaletteObject,
  ServerObject,
  SlidersObject,
} from "./objects.ts";

const OBJECTS = {
  general: SlidersObject,
  books: BookObject,
  banks: BankCardObject,
  appearance: PaletteObject,
  agents: ServerObject,
};

export const SectionHead = Html.component({
  name: "SectionHead",
  props: Schema.Struct({ section: Schema.Literals(SETTINGS_IDS), title: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook, theme: Theme },
  queries: {
    books: { query: ListBooks, args: () => ({}) },
    banks: { query: BankStatus, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { section, title } = h.props;
    const books = AsyncResult.getOrElse(h.queries.books, () => []);
    const { links } = AsyncResult.getOrElse(h.queries.banks, () => ({ links: [] }));

    return SectionTitle(h, {
      title,
      subtitle: standingOf(section, {
        book: h.reads.book,
        books: books.length,
        linked: links.length,
        theme: h.reads.theme.shown,
      }),
      object: OBJECTS[section](h),
    });
  },
});
