import { ItemCategory, Product } from "@reeve/contract/catalog";
import type { ReceiptUnit } from "@reeve/contract/catalog";
import { UNITS } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { LabeledField, TextField } from "@reeve/ui/field";
import { TextInput } from "@reeve/ui/input";
import { ChoicePicker } from "@reeve/ui/picker";
import { ChoiceSelect } from "@reeve/ui/select";
import { TextArea } from "@reeve/ui/textarea";
import { inBook, writeAt, writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { ListProducts, TryCreateProduct, TryUpdateProduct } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { itemCategoryItems, UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import {
  changesOf,
  draftOf,
  isEdited,
  isSaveable,
  misreadsSize,
  ProductDraftSchema,
} from "../draft.ts";
import { ALL_PRODUCTS } from "../products.ts";
import { withKinds } from "../tree.ts";

const NONE = "none";

const UNIT_ITEMS = UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit] }));

const SIZE_UNIT_ITEMS: readonly {
  readonly value: ReceiptUnit | typeof NONE;
  readonly label: string;
}[] = [{ value: NONE, label: "—" }, ...UNIT_ITEMS];

export const ProductEditorMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: ProductDraftSchema },
  RequestedSave: {},
  ClickedCancel: {},
  SucceededCreate: { product: Schema.String },
  SucceededUpdate: {},
  FailedSave: { message: Schema.String },
});

const onFailure = (problem: { readonly message: string }) =>
  ProductEditorMessage.FailedSave({ message: describeFailure(problem).message });

export const ProductEditor = Html.component({
  name: "ProductEditor",
  props: Schema.Struct({
    product: Schema.NullOr(Product),
    categories: Schema.Array(ItemCategory),
  }),
  model: ProductDraftSchema,
  message: ProductEditorMessage,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: (draft, { product }) => ({ dirty: isEdited(draft, product) }),
      onChange: ({ saveAsked }) => (saveAsked ? ProductEditorMessage.RequestedSave() : undefined),
    },
  },
  queries: {
    others: {
      query: ListProducts,
      args: ({ reads }) => inBook(reads.book, { limit: ALL_PRODUCTS }),
    },
  },
}).make({
  init: ($) => draftOf($.props.product),
  update: {
    UpdatedDraft: ($, { draft }) => $.set(draft),
    RequestedSave: ($) => {
      const { book } = $.reads;
      const { product } = $.props;
      if (!isSaveable($.model)) {
        return $.send(
          Pane,
          PaneMessage.FailedSave({
            message: misreadsSize($.model)
              ? "What one piece holds is not a number."
              : "A product needs a name.",
          }),
        );
      }
      const changes = changesOf($.model, product);
      const saving = $.send(Pane, PaneMessage.StartedSave());
      return product === null
        ? saving.run(
            TryCreateProduct.make(writeTo(book, { ...changes, name: $.model.name.trim() })).pipe(
              Command.match({
                onSuccess: ({ id }) => ProductEditorMessage.SucceededCreate({ product: id }),
                onFailure,
              }),
            ),
          )
        : saving.run(
            TryUpdateProduct.make(writeAt(book, product.id, changes)).pipe(
              Command.match({
                onSuccess: () => ProductEditorMessage.SucceededUpdate(),
                onFailure,
              }),
            ),
          );
    },
    ClickedCancel: ($) => $.send(Pane, PaneMessage.CancelledEditor()),
    SucceededCreate: ($, { product }) => {
      const saved = $.send(Pane, PaneMessage.SucceededSave());
      return $.reads.pane.asking
        ? saved
        : saved.run(goToRoute(AppRoute.Product({ params: { product } })));
    },
    SucceededUpdate: ($) => $.send(Pane, PaneMessage.SucceededSave()),
    FailedSave: ($, problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
  },
  view: (h, draft) => {
    const { categories, product } = h.props;
    const { products } = AsyncResult.getOrElse(h.queries.others, () => ({ products: [] }));
    const under: ReadonlySet<string> =
      product === null ? new Set() : withKinds(products, product.id);
    const formId = h.id("form");
    const changed = (change: Partial<typeof draft>) =>
      ProductEditorMessage.UpdatedDraft({ draft: { ...draft, ...change } });

    return PaneFrame(h, {
      props: { title: product === null ? "New product" : `Edit ${product.name}` },
      slots: {
        body: h.form
          .id(formId)
          .class("grid gap-4")
          .on("submit", ProductEditorMessage.RequestedSave())
          .children(
            TextField(h, "Name", {
              autofocus: product === null,
              value: draft.name,
              onUpdate: (name) => changed({ name }),
            }),
            LabeledField(h, "Item category", () =>
              h.div.class("w-full").children(
                ChoicePicker(h, {
                  key: "item-category",
                  props: {
                    label: "Item category",
                    placeholder: "None",
                    none: "None",
                    class: "w-full",
                    items: itemCategoryItems(categories),
                    value: draft.itemCategoryId,
                  },
                  onEmit: { Picked: ({ value }) => changed({ itemCategoryId: value }) },
                }),
              ),
            ),
            LabeledField(h, "A kind of", () =>
              h.div.class("w-full").children(
                ChoicePicker(h, {
                  key: "parent",
                  props: {
                    label: "A kind of",
                    placeholder: "Nothing more generic",
                    none: "Nothing more generic",
                    class: "w-full",
                    items: products.flatMap(({ id, name }) =>
                      under.has(id) ? [] : [{ value: id, label: name }],
                    ),
                    value: draft.parentId,
                  },
                  onEmit: { Picked: ({ value }) => changed({ parentId: value }) },
                }),
              ),
            ),
            LabeledField(h, "Compare prices per", () =>
              ChoiceSelect(h, {
                key: "unit",
                label: "Compare prices per",
                items: UNIT_ITEMS,
                value: draft.unit,
                onPick: (unit) => changed({ unit }),
              }),
            ),
            LabeledField(h, "One piece holds", (id) =>
              h.div.class("grid w-full grid-cols-2 gap-2").children(
                TextInput(h, {
                  id,
                  placeholder: "Size",
                  inputMode: "decimal",
                  invalid: misreadsSize(draft),
                  value: draft.size,
                  onUpdate: (size) => changed({ size }),
                }),
                ChoiceSelect(h, {
                  key: "size-unit",
                  label: "Unit of the size",
                  items: SIZE_UNIT_ITEMS,
                  value: draft.sizeUnit ?? NONE,
                  onPick: (unit) => changed({ sizeUnit: unit === NONE ? null : unit }),
                }),
              ),
            ),
            LabeledField(h, "Notes", () =>
              TextArea(h, {
                label: "Notes",
                value: draft.notes,
                onUpdate: (notes) => changed({ notes }),
              }),
            ),
          ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", ProductEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, {
              type: "submit",
              disabled: !isSaveable(draft),
              loading: h.reads.pane.saving,
            })
              .attr("form", formId)
              .children(product === null ? "Create product" : "Save"),
          ],
        }),
      },
    });
  },
});
