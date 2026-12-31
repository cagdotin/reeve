import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ItemCategory, Product, ReceiptUnit } from "@reeve/contract/catalog";
import { isUnit } from "@reeve/contract/receipts";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { TextInput } from "@reeve/ui/input";
import { ChoiceSelect } from "@reeve/ui/select";
import { inBook } from "#api/book-data";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { CellInput } from "#components/CellInput";
import { UnitSelect } from "#receipts/components/line-selects";
import { itemCategoryItems, parseQuantity, textOrNull } from "#receipts/measures";
import { notifyFailure } from "#toasts/services/Notify";
import { ALL_PRODUCTS, ListProducts } from "../queries/ListProducts.ts";
import { UpdateProduct } from "../services/UpdateProduct.ts";
import { withKinds } from "../tree.ts";
import { UNIT_ITEMS } from "./NewProduct.ts";

const NONE = "none";

const orNull = (value: string) => (value === NONE ? null : value);

const ProductFormMessage = UiSchema.TaggedEnum({
  CommittedName: { name: Schema.String },
  CommittedNotes: { notes: Schema.String },
  PickedParent: { value: Schema.String },
  PickedCategory: { value: Schema.String },
  PickedUnit: { value: Schema.String },
  PickedSizeUnit: { unit: Schema.NullOr(ReceiptUnit) },
  UpdatedSize: { size: Schema.String },
  LeftSize: {},
  FailedWrite: FailureSchema.fields,
  Closed: {},
});

export const ProductFormEvents = UiSchema.TaggedEnum({ Closed: {} });

const Labelled = <M, R>(h: Html.H<M>, label: string, control: View.Content<M, R>) =>
  h.div
    .key(label)
    .class("grid min-w-0 content-start gap-1")
    .children(h.span.class("text-xs text-muted-foreground").children(label), control);

export const EditProductDialog = Html.component({
  name: "EditProductDialog",
  props: Schema.Struct({ product: Product, categories: Schema.Array(ItemCategory) }),
  model: Schema.Struct({ size: Schema.NullOr(Schema.String) }),
  message: ProductFormMessage,
  events: ProductFormEvents,
  reads: { book: OpenBook },
  queries: {
    others: {
      query: ListProducts,
      args: ({ reads }) => inBook(reads.book, { limit: ALL_PRODUCTS }),
    },
  },
}).make({
  init: () => ({ size: null }),
  update: ($, message) => {
    const { product } = $.props;

    const save = (change: Parameters<typeof UpdateProduct.make>[0]["payload"]) =>
      UpdateProduct.make({
        params: { book: $.reads.book.id, id: product.id },
        payload: change,
      }).pipe(Command.match(reported(ProductFormMessage.FailedWrite)));

    return ProductFormMessage.match(message, {
      CommittedName: ({ name }) =>
        name.trim() === "" ? $.model : $.run(save({ name: name.trim() })),
      CommittedNotes: ({ notes }) => $.run(save({ notes: textOrNull(notes) })),
      PickedParent: ({ value }) => $.run(save({ parentId: orNull(value) })),
      PickedCategory: ({ value }) => $.run(save({ itemCategoryId: orNull(value) })),
      PickedUnit: ({ value }) => (isUnit(value) ? $.run(save({ unit: value })) : $.model),
      PickedSizeUnit: ({ unit }) => $.run(save({ sizeUnit: unit })),
      UpdatedSize: ({ size }) => $.evolve({ size }),
      LeftSize: () => {
        if ($.model.size === null) {
          return $.model;
        }

        const size = parseQuantity($.model.size);
        const left = $.evolve({ size: null });

        return size === product.size ? left : left.run(save({ size }));
      },
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
      Closed: () => $.emit(ProductFormEvents.Closed()),
    });
  },
  view: (h, { size }) => {
    const { categories, product } = h.props;
    const { products } = AsyncResult.getOrElse(h.queries.others, () => ({ products: [] }));
    const under = withKinds(products, product.id);

    const parents = products.flatMap(({ id, name }) =>
      under.has(id) ? [] : [{ value: id, label: name }],
    );

    return Dialog(h, {
      key: "edit-product",
      open: true,
      class: "max-w-xl",
      title: `Edit ${product.name}`,
      onClose: ProductFormMessage.Closed(),
      children: [
        h.section.class("grid gap-3 sm:grid-cols-2").children(
          Labelled(
            h,
            "Name",
            CellInput(h, {
              key: "name",
              props: { label: "Name", class: "border-input", value: product.name },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => ProductFormMessage.CommittedName({ name: text }),
              },
            }),
          ),
          Labelled(
            h,
            "A kind of",
            ChoiceSelect(h, {
              key: "parent",
              props: {
                items: [{ value: NONE, label: "Nothing more generic" }, ...parents],
                value: product.parentId ?? NONE,
              },
              onEmit: { Picked: ({ value }) => ProductFormMessage.PickedParent({ value }) },
            }),
          ),
          Labelled(
            h,
            "Item category",
            ChoiceSelect(h, {
              key: "item-category",
              props: {
                items: [{ value: NONE, label: "None" }, ...itemCategoryItems(categories)],
                value: product.itemCategoryId ?? NONE,
              },
              onEmit: { Picked: ({ value }) => ProductFormMessage.PickedCategory({ value }) },
            }),
          ),
          Labelled(
            h,
            "Compare prices per",
            ChoiceSelect(h, {
              key: "unit",
              props: { items: UNIT_ITEMS, value: product.unit },
              onEmit: { Picked: ({ value }) => ProductFormMessage.PickedUnit({ value }) },
            }),
          ),
          Labelled(
            h,
            "One piece holds",
            h.div.class("flex gap-1.5").children(
              TextInput(h, {
                label: "Size",
                placeholder: "Size",
                inputMode: "decimal",
                class: "w-24",
                value: size ?? (product.size === null ? "" : String(product.size)),
                onUpdate: (text) => ProductFormMessage.UpdatedSize({ size: text }),
                onLeave: ProductFormMessage.LeftSize(),
              }),
              UnitSelect(h, {
                key: "size-unit",
                class: "w-24 border-input",
                value: product.sizeUnit,
                onPick: (unit) => ProductFormMessage.PickedSizeUnit({ unit }),
              }),
            ),
          ),
          Labelled(
            h,
            "Notes",
            CellInput(h, {
              key: "notes",
              props: { label: "Notes", class: "border-input", value: product.notes ?? "" },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => ProductFormMessage.CommittedNotes({ notes: text }),
              },
            }),
          ),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", ProductFormMessage.Closed()).children("Done"),
      ],
    });
  },
});
