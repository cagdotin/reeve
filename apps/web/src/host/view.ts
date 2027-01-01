import { Schema } from "effect";

const NamedSchema = Schema.Struct({ id: Schema.String, name: Schema.String });

export const PageViewSchema = Schema.Struct({
  title: Schema.String,
  search: Schema.NullOr(Schema.String),
  selected: Schema.Array(Schema.String),
});

export type PageView = typeof PageViewSchema.Type;

export const ShellViewSchema = Schema.Struct({
  book: NamedSchema,
  href: Schema.String,
  page: Schema.String,
  account: Schema.NullOr(NamedSchema),
  pane: Schema.NullOr(Schema.Struct({ kind: Schema.String, id: Schema.NullOr(Schema.String) })),
  unsaved: Schema.Boolean,
});

export type ShellView = typeof ShellViewSchema.Type;
