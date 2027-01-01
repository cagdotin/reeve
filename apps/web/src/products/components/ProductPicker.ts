import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ItemCategory, ReceiptUnit } from "@reeve/contract/catalog";
import type { ProductSuggestion } from "@reeve/contract/catalog";
import { Checkbox } from "@reeve/ui/checkbox";
import { Label } from "@reeve/ui/field";
import { Box, Plus, Sparkles, X } from "@reeve/ui/icons";
import { onceLeft } from "@reeve/ui/leaving";
import { Picker } from "@reeve/ui/picker";
import type { PickerItem } from "@reeve/ui/picker";
import { inBook, writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { AssignProduct, CreateProduct, ListProducts, SuggestProducts } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";

const SUGGESTED = 6;

const FOUND = 8;

const CREATE = "create";

const CLEAR = "clear";

const NOT = "not:";

const REASONS: Record<ProductSuggestion["reason"], string> = {
  alias: "alias",
  "store-alias": "store alias",
  code: "code",
  name: "name",
  "alias-text": "alias text",
};

const percent = (score: number) => `${Math.round(score * 100)}%`;

const PickedLineSchema = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  code: Schema.NullOr(Schema.String),
  unit: Schema.NullOr(ReceiptUnit),
  itemCategoryId: ItemCategory.fields.parentId,
  productId: Schema.NullOr(Schema.String),
  product: Schema.NullOr(Schema.String),
});

const RemembersSchema = Schema.Struct({ remember: Schema.Boolean, similar: Schema.Boolean });

export const ProductPickerMessage = UiSchema.TaggedEnum({
  Entered: {},
  Left: {},
  UpdatedText: { text: Schema.String },
  PickedItem: { item: Schema.String },
  ToggledRemember: { remember: Schema.Boolean },
  ToggledSimilar: { similar: Schema.Boolean },
  CreatedProduct: { product: Schema.String, remembers: RemembersSchema },
});

const ProductPickerDefinition = Html.component({
  name: "ProductPicker",
  props: Schema.Struct({
    line: PickedLineSchema,
    payeeId: Schema.NullOr(Schema.String),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    entered: Schema.Boolean,
    typed: Schema.NullOr(Schema.String),
    ...RemembersSchema.fields,
  }),
  message: ProductPickerMessage,
  reads: { book: OpenBook },
  queries: {
    suggestions: {
      query: SuggestProducts,
      args: ({ model, props: { line, payeeId }, reads }) =>
        model.entered
          ? inBook(reads.book, {
              text: line.text,
              limit: SUGGESTED,
              ...(payeeId !== null && { payeeId }),
              ...(line.code !== null && { code: line.code }),
            })
          : undefined,
    },
    found: {
      query: ListProducts,
      dropPrevious: true,
      args: ({ model: { entered, typed }, reads }) => {
        const query = typed?.trim() ?? "";
        return entered && query !== "" ? inBook(reads.book, { query, limit: FOUND }) : undefined;
      },
    },
  },
});

const creating = (name: string): readonly PickerItem[] =>
  name === "" ? [] : [{ value: CREATE, label: `Create “${name}”`, icon: Plus }];

const suggestedItems = (
  text: string,
  suggestions: readonly ProductSuggestion[],
): readonly PickerItem[] =>
  suggestions.flatMap(({ product, productId, reason, score }, row) => {
    const place = { group: `Suggestions for “${text}”`, row };
    return [
      {
        ...place,
        value: productId,
        label: product,
        icon: Sparkles,
        hint: score === 1 ? REASONS[reason] : `${REASONS[reason]} · ${percent(score)}`,
      },
      {
        ...place,
        value: NOT + productId,
        label: `Not ${product}`,
        icon: X,
        iconOnly: true,
        stays: true,
      },
    ];
  });

const Remembering = ProductPickerDefinition.fragment(
  (h, { remember, similar }: typeof RemembersSchema.Type) =>
    h.div.class("grid gap-1.5 border-t p-2.5").children(
      Label(h, "text-xs font-normal sm:text-xs").children(
        Checkbox(h, {
          key: "remember",
          checked: remember && h.props.payeeId !== null,
          disabled: h.props.payeeId === null,
          onToggle: (on) => ProductPickerMessage.ToggledRemember({ remember: on }),
        }),
        "Remember for this store",
      ),
      Label(h, "text-xs font-normal sm:text-xs").children(
        Checkbox(h, {
          key: "similar",
          checked: similar,
          onToggle: (on) => ProductPickerMessage.ToggledSimilar({ similar: on }),
        }),
        "Also set it on other lines like this",
      ),
    ),
);

const UNTOUCHED = { entered: false, typed: null, remember: true, similar: true };

const nameToCreate = (typed: string | null, text: string) =>
  typed === null || typed.trim() === "" ? text.trim() : typed.trim();

export const ProductPicker = ProductPickerDefinition.make({
  init: () => UNTOUCHED,
  update: ($, message) => {
    const { book } = $.reads;
    const { line, payeeId } = $.props;
    const { remember, similar } = $.model;
    const params = { book: book.id, line: line.id };
    const assign = (product: string, remembers: typeof RemembersSchema.Type) =>
      $.evolve({ typed: null }).run(
        AssignProduct.make({
          params,
          payload: {
            productId: product,
            remember: remembers.remember && payeeId !== null,
            applyToSimilar: remembers.similar,
          },
        }).pipe(Command.asNoop),
      );
    return ProductPickerMessage.match(message, {
      Entered: () => $.evolve({ entered: true }),
      Left: () => $.set(UNTOUCHED),
      UpdatedText: ({ text }) => $.evolve({ typed: text }),
      ToggledRemember: (toggled) => $.evolve({ remember: toggled.remember }),
      ToggledSimilar: (toggled) => $.evolve({ similar: toggled.similar }),
      CreatedProduct: ({ product, remembers }) => assign(product, remembers),
      PickedItem: ({ item }) => {
        if (item === CLEAR) {
          return $.evolve({ typed: null }).run(
            AssignProduct.make({ params, payload: { productId: null } }).pipe(Command.asNoop),
          );
        }
        if (item === CREATE) {
          return $.run(
            CreateProduct.make(
              writeTo(book, {
                name: nameToCreate($.model.typed, line.text),
                ...(line.unit !== null && { unit: line.unit }),
                ...(line.itemCategoryId !== null && { itemCategoryId: line.itemCategoryId }),
              }),
            ).pipe(
              Command.map(
                whenDone(({ id }) =>
                  ProductPickerMessage.CreatedProduct({
                    product: id,
                    remembers: { remember, similar },
                  }),
                ),
              ),
            ),
          );
        }
        return item.startsWith(NOT)
          ? $.run(
              AssignProduct.make({
                params,
                payload: { notProductId: item.slice(NOT.length) },
              }).pipe(Command.asNoop),
            )
          : assign(item, { remember, similar });
      },
    });
  },
  view: (h, model) => {
    const { line } = h.props;
    const { found, suggestions } = h.queries;
    const typed = model.typed?.trim() ?? "";
    const { products } = AsyncResult.getOrElse(found, () => ({ products: [], total: 0 }));
    const searched = AsyncResult.isSuccess(found);
    const named = products.some(({ name }) => name.toLowerCase() === typed.toLowerCase());
    const items =
      typed === ""
        ? [
            ...suggestedItems(
              line.text,
              AsyncResult.getOrElse(suggestions, () => []),
            ),
            ...creating(line.text.trim()),
            ...(line.productId === null ? [] : [{ value: CLEAR, label: "No product", icon: X }]),
          ]
        : [
            ...products.map(({ id, name }) => ({ value: id, label: name, icon: Box })),
            ...(searched && !named ? creating(typed) : []),
          ];
    return h.div
      .class("min-w-0")
      .on("focusin", ProductPickerMessage.Entered())
      .on("focusout", ({ within }) =>
        within ? undefined : onceLeft(ProductPickerMessage.Left())(),
      )
      .children(
        Picker(h, {
          key: "product",
          props: {
            label: "Product",
            placeholder: "Product…",
            cell: true,
            icon: Box,
            found: true,
            class: h.props.class,
            items,
            value: model.typed ?? line.product ?? "",
          },
          onEmit: {
            Updated: ({ item, value }) =>
              item === null
                ? ProductPickerMessage.UpdatedText({ text: value })
                : ProductPickerMessage.PickedItem({ item }),
          },
          slots: { footer: Remembering(h, model) },
        }),
      );
  },
});
