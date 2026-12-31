import type { Book } from "../book.ts";
import type { BookInput } from "../handler.ts";

export type FormulaQuery = FormulaQueries[string];

export type FormulaQueries = NonNullable<BookInput<"evaluate_formula">["queries"]>;

export class FormulaContext {
  readonly book: Book;
  readonly queries: FormulaQueries;

  constructor(book: Book, queries: FormulaQueries) {
    this.book = book;
    this.queries = queries;
  }
}
