import type { Book } from "../book.ts";
import type { TimeFrameMode } from "./dates.ts";
import type { Condition, ConditionsOp } from "./lines.ts";

export interface FormulaQuery {
  readonly conditions?: readonly Condition[];
  readonly conditionsOp?: ConditionsOp;
  readonly timeFrame?: { start?: string; end?: string; mode?: TimeFrameMode };
}

export type FormulaQueries = Readonly<Record<string, FormulaQuery>>;

export class FormulaContext {
  readonly book: Book;
  readonly queries: FormulaQueries;

  constructor(book: Book, queries: FormulaQueries) {
    this.book = book;
    this.queries = queries;
  }
}
