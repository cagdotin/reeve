import { Category, CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const CategoryRequestSchema = UiSchema.TaggedEnum({
  CreatingGroup: {},
  CreatingCategory: {
    group: Schema.NullOr(CategoryGroup),
    parent: Schema.NullOr(Category),
  },
  EditingGroup: { group: CategoryGroup },
  EditingCategory: { category: Category },
  DeletingGroup: { group: CategoryGroup },
  DeletingCategory: { category: Category, group: CategoryGroup },
});

export type CategoryRequest = typeof CategoryRequestSchema.Type;
