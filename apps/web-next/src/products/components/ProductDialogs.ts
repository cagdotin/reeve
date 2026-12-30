import type { Html } from "effect/ui/html";
import { ProductRequestSchema } from "../request.ts";
import type { ProductRequest } from "../request.ts";
import { CategorizeProductsDialog } from "./CategorizeProducts.ts";
import { DeleteProductsDialog } from "./DeleteProducts.ts";
import { ItemCategoriesDialog } from "./ItemCategories.ts";
import { MergeProductsDialog } from "./MergeProducts.ts";
import { NewProductDialog } from "./NewProduct.ts";

export interface ProductDialogsOptions<M> {
  readonly onClose: M;
  readonly onDeleted: M;
  readonly onCategorized: M;
}

export const ProductDialogs = <M>(
  h: Html.H<M>,
  request: ProductRequest,
  { onCategorized, onClose, onDeleted }: ProductDialogsOptions<M>,
) => {
  const closes = { Closed: () => onClose };

  return h.div.class("contents").children(
    ProductRequestSchema.match(request, {
      Creating: () => NewProductDialog(h, { onEmit: closes }),
      ManagingCategories: () => ItemCategoriesDialog(h, { onEmit: closes }),
      Merging: ({ products }) => MergeProductsDialog(h, { props: { products }, onEmit: closes }),
      Deleting: ({ products }) =>
        DeleteProductsDialog(h, {
          props: { products },
          onEmit: { ...closes, Deleted: () => onDeleted },
        }),
      Categorizing: ({ products }) =>
        CategorizeProductsDialog(h, {
          props: { products },
          onEmit: { ...closes, Categorized: () => onCategorized },
        }),
    }),
  );
};
