import { Context } from "effect";
import type { Book } from "./book.ts";
import { invalid } from "./book.ts";
import { UNDO_DEPTH } from "./db/open.ts";

export const Caller = Context.Reference<string | null>("@reeve/engine/step-authors/Caller", {
  defaultValue: () => null,
});

export interface StepAuthors {
  readonly record: (step: number, caller: string) => void;
  readonly of: (step: number) => string | undefined;
}

export const noStepAuthors = (): StepAuthors => {
  const authors = new Map<number, string>();
  return {
    record: (step, caller) => {
      authors.set(step, caller);
      const [oldest] = authors.keys();
      if (oldest !== undefined && authors.size > UNDO_DEPTH) {
        authors.delete(oldest);
      }
    },
    of: (step) => authors.get(step),
  };
};

export const recordAuthor =
  ({ authors, caller }: Pick<Book, "authors" | "caller">) =>
  (step: number) => {
    if (caller !== null) {
      authors.record(step, caller);
    }
  };

export const refuseStepOfAnother =
  ({ authors }: Pick<Book, "authors">, caller: string) =>
  (step: number) => {
    if (authors.of(step) !== caller) {
      invalid(
        "The latest change is someone else's, or reeve no longer knows whose it is. Nothing was undone",
      );
    }
  };
