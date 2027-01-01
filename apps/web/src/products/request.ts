import { Product, ReceiptUnit } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";

const ProductRefSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  unit: ReceiptUnit,
});

export const ProductRefsSchema = Schema.Array(ProductRefSchema);

type ProductRef = typeof ProductRefSchema.Type;

export const refOf = ({ id, name, unit }: ProductRef): ProductRef => ({ id, name, unit });

export const ProductRequestSchema = UiSchema.TaggedEnum({
  ManagingCategories: {},
  Merging: { products: ProductRefsSchema },
  Deleting: { products: ProductRefsSchema },
  Categorizing: { products: ProductRefsSchema },
});

export type ProductRequest = typeof ProductRequestSchema.Type;

export const ProductEditSchema = UiSchema.TaggedEnum({
  Creating: {},
  Editing: { product: Product },
});

export const productPane = definePane(ProductEditSchema);

export const countOf = (products: readonly ProductRef[]) => {
  const [first] = products;
  return products.length === 1 && first !== undefined ? first.name : `${products.length} products`;
};
