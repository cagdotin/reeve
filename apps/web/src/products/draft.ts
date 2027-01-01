import { ReceiptUnit } from "@reeve/contract/catalog";
import type { Product } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { parseQuantity, textOrNull } from "#receipts/measures";

export const ProductDraftSchema = Schema.Struct({
  name: Schema.String,
  parentId: Schema.NullOr(Schema.String),
  itemCategoryId: Schema.NullOr(Schema.String),
  unit: ReceiptUnit,
  size: Schema.String,
  sizeUnit: Schema.NullOr(ReceiptUnit),
  notes: Schema.String,
});

export type ProductDraft = typeof ProductDraftSchema.Type;

const EMPTY: ProductDraft = {
  name: "",
  parentId: null,
  itemCategoryId: null,
  unit: "piece",
  size: "",
  sizeUnit: null,
  notes: "",
};

export const draftOf = (product: Product | null): ProductDraft =>
  product === null
    ? EMPTY
    : {
        name: product.name,
        parentId: product.parentId,
        itemCategoryId: product.itemCategoryId,
        unit: product.unit,
        size: product.size === null ? "" : String(product.size),
        sizeUnit: product.sizeUnit,
        notes: product.notes ?? "",
      };

const fieldsOf = ({ name, notes, size, ...picked }: ProductDraft) => ({
  ...picked,
  name: name.trim(),
  size: parseQuantity(size),
  notes: textOrNull(notes),
});

export const misreadsSize = ({ size }: ProductDraft) =>
  size.trim() !== "" && parseQuantity(size) === null;

export const isSaveable = (draft: ProductDraft) => draft.name.trim() !== "" && !misreadsSize(draft);

export const changesOf = (draft: ProductDraft, product: Product | null) => {
  const before = fieldsOf(draftOf(product));
  const after = fieldsOf(draft);
  return {
    ...(after.name !== before.name && { name: after.name }),
    ...(after.parentId !== before.parentId && { parentId: after.parentId }),
    ...(after.itemCategoryId !== before.itemCategoryId && {
      itemCategoryId: after.itemCategoryId,
    }),
    ...(after.unit !== before.unit && { unit: after.unit }),
    ...(after.size !== before.size && { size: after.size }),
    ...(after.sizeUnit !== before.sizeUnit && { sizeUnit: after.sizeUnit }),
    ...(after.notes !== before.notes && { notes: after.notes }),
  };
};

export const isEdited = (draft: ProductDraft, product: Product | null) =>
  misreadsSize(draft) || Object.keys(changesOf(draft, product)).length > 0;
