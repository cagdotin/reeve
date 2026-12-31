import { Query } from "effect/ui";

export const BookData = Query.Tag("book-data");

export const refreshesBook = () => [BookData];

export const inBook = <const Q>(book: { readonly id: string }, query: Q) => ({
  params: { book: book.id },
  query,
});

export const writeTo = <const P>(book: { readonly id: string }, payload: P) => ({
  params: { book: book.id },
  payload,
});

export const FRESH = "30 seconds";

export const writeAt = <const P>(book: { readonly id: string }, id: string, payload: P) => ({
  params: { book: book.id, id },
  payload,
});

interface InBook {
  readonly reads: { readonly book: { readonly id: string } };
}

export const ofBook = ({ reads }: InBook) => ({ params: { book: reads.book.id } });

export const allOfBook = ({ reads }: InBook) => inBook(reads.book, {});
