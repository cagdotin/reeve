import type { Catalog, FileSuccess, OperationName } from "@reeve/contract/catalog";
import type { Effect, Schema } from "effect";
import type { Book } from "./book.ts";
import type { Books } from "./books.ts";
import type { Slices } from "./slices.ts";

export type OperationInput<K extends OperationName> = Catalog[K]["input"]["Type"];

export type OperationSuccess<K extends OperationName> = Catalog[K]["success"] extends FileSuccess
  ? Uint8Array
  : Catalog[K]["success"] extends Schema.Top
    ? Catalog[K]["success"]["Type"]
    : never;

export type OperationError<K extends OperationName> = Catalog[K]["error"]["Type"];

export type BookInput<K extends OperationName> = Omit<OperationInput<K>, "book">;

export type Handler<K extends OperationName> = "book" extends keyof OperationInput<K>
  ? Catalog[K] extends { readonly network: true } | { readonly opensOwnWrites: true }
    ? (
        book: Book,
        input: BookInput<K>,
        books: Books["Service"],
      ) => Effect.Effect<OperationSuccess<K>, OperationError<K>>
    : (book: Book, input: BookInput<K>) => OperationSuccess<K>
  : (
      books: Books["Service"],
      input: OperationInput<K>,
    ) => Effect.Effect<OperationSuccess<K>, OperationError<K>>;

export type SlicedHandler<K extends OperationName> = (
  book: Book,
  input: BookInput<K>,
) => Slices<OperationSuccess<K>>;

export type DomainHandlers<Ops> = { readonly [K in keyof Ops & OperationName]: Handler<K> };
