import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ItemCategory, ReceiptUnit } from "@reeve/contract/catalog";
import type { ProductSuggestion } from "@reeve/contract/catalog";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { cn } from "@reeve/ui-next/cn";
import { Label } from "@reeve/ui-next/field";
import { Icon } from "@reeve/ui-next/icon";
import type { IconData } from "@reeve/ui-next/icon";
import { Box, Plus, Sparkles, X } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { ControlledPopover } from "@reeve/ui-next/popover";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { ListProducts } from "../queries/ListProducts.ts";
import { SuggestProducts } from "../queries/SuggestProducts.ts";
import { AssignProduct } from "../services/AssignProduct.ts";
import { CreateProduct } from "../services/CreateProduct.ts";
import { RejectAlias } from "../services/RejectAlias.ts";

const SUGGESTED = 6;

const FOUND = 8;

const REASONS: Record<ProductSuggestion["reason"], string> = {
  alias: "alias",
  "store-alias": "store alias",
  code: "code",
  name: "name",
  "alias-text": "alias text",
};

const PickedLineSchema = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  code: Schema.NullOr(Schema.String),
  unit: Schema.NullOr(ReceiptUnit),
  itemCategoryId: ItemCategory.fields.parentId,
  productId: Schema.NullOr(Schema.String),
  product: Schema.NullOr(Schema.String),
});

const ProductPickerMessage = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  UpdatedSearch: { search: Schema.String },
  ToggledRemember: { remember: Schema.Boolean },
  ToggledSimilar: { similar: Schema.Boolean },
  PickedProduct: { product: Schema.NullOr(Schema.String) },
  ClickedCreate: { name: Schema.String },
  ClickedReject: { product: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const ProductPickerDefinition = Html.component({
  name: "ProductPicker",
  props: Schema.Struct({ line: PickedLineSchema, payeeId: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({
    open: Schema.Boolean,
    search: Schema.String,
    remember: Schema.Boolean,
    similar: Schema.Boolean,
  }),
  message: ProductPickerMessage,
  reads: { book: OpenBook },
  queries: {
    suggestions: {
      query: SuggestProducts,
      args: ({ model, props: { line, payeeId }, reads }) =>
        model.open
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
      args: ({ model, reads }) =>
        model.open && model.search.trim() !== ""
          ? inBook(reads.book, { query: model.search.trim(), limit: FOUND })
          : undefined,
    },
  },
});

type Message = typeof ProductPickerMessage.Type;

const Option = (
  h: Html.H<Message>,
  icon: IconData,
  onPick: Message,
  children: View.Children<Message, never>,
) =>
  h.button
    .class(
      "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] outline-none hover:bg-accent focus-visible:bg-accent",
    )
    .attr("type", "button")
    .on("click", onPick)
    .children(Icon(h, icon, "size-3.5 text-muted-foreground"), ...children);

const Suggestions = ProductPickerDefinition.fragment((h) => {
  const { suggestions } = h.queries;
  const each = AsyncResult.getOrElse(suggestions, () => []);

  return h.div.class("contents").children(
    h.p
      .class("px-2 pt-1 pb-0.5 text-[11px] font-medium text-muted-foreground")
      .children(`Suggestions for “${h.props.line.text}”`),
    each.map(({ product, productId, reason, score }) =>
      h.div
        .key(productId)
        .class("group/item flex items-center")
        .children(
          Option(h, Sparkles, ProductPickerMessage.PickedProduct({ product: productId }), [
            h.span.class("min-w-0 flex-1 truncate").children(product),
            h.span
              .class("text-[11px] text-muted-foreground")
              .children(`${REASONS[reason]} · ${Math.round(score * 100)}%`),
          ]),
          Button(h, { size: "icon", variant: "ghost" })
            .attrs({
              title: "Not this product: never suggest it for this text",
              "aria-label": `Not ${product}`,
            })
            .on("click", ProductPickerMessage.ClickedReject({ product: productId }))
            .children(Icon(h, X)),
        ),
    ),
    AsyncResult.isSuccess(suggestions) && each.length === 0
      ? h.p.class("px-2 py-1.5 text-xs text-muted-foreground").children("No suggestions.")
      : null,
  );
});

const Panel = ProductPickerDefinition.fragment(
  (h, { remember, search, similar }: { remember: boolean; search: string; similar: boolean }) => {
    const { line, payeeId } = h.props;
    const typed = search.trim();
    const found = AsyncResult.getOrElse(h.queries.found, () => ({ products: [], total: 0 }));
    const name = typed === "" ? line.text.trim() : typed;

    return h.div.class("grid w-full").children(
      h.div.class("border-b p-2").children(
        TextInput(h, {
          type: "search",
          autofocus: true,
          label: "Search products",
          placeholder: "Search products",
          value: search,
          onUpdate: (text) => ProductPickerMessage.UpdatedSearch({ search: text }),
        }),
      ),
      ScrollArea(h, { class: "h-auto max-h-64" }).children(
        h.div
          .class("grid p-1")
          .children(
            typed === ""
              ? Suggestions(h)
              : found.products.map((product) =>
                  Option(h, Box, ProductPickerMessage.PickedProduct({ product: product.id }), [
                    h.span.class("min-w-0 flex-1 truncate").children(product.name),
                  ]).key(product.id),
                ),
            name === ""
              ? null
              : Option(h, Plus, ProductPickerMessage.ClickedCreate({ name }), [
                  h.span.class("min-w-0 flex-1 truncate").children(`Create “${name}”`),
                ]).key("create"),
          ),
      ),
      h.div.class("grid gap-1.5 border-t p-2.5 text-xs").children(
        Label(h, "text-xs font-normal sm:text-xs").children(
          Checkbox(h, {
            key: "remember",
            checked: remember && payeeId !== null,
            disabled: payeeId === null,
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
        line.productId === null
          ? null
          : Button(h, { variant: "ghost", class: "justify-self-start" })
              .on("click", ProductPickerMessage.PickedProduct({ product: null }))
              .children(Icon(h, X), "Clear product"),
      ),
    );
  },
);

const CLOSED = { open: false, search: "", remember: true, similar: true };

export const ProductPicker = ProductPickerDefinition.make({
  init: () => CLOSED,
  update: ($, message) => {
    const { book } = $.reads;
    const { line, payeeId } = $.props;

    return ProductPickerMessage.match(message, {
      Opened: () => $.evolve({ open: true }),
      Closed: () => $.set(CLOSED),
      UpdatedSearch: ({ search }) => $.evolve({ search }),
      ToggledRemember: ({ remember }) => $.evolve({ remember }),
      ToggledSimilar: ({ similar }) => $.evolve({ similar }),
      PickedProduct: ({ product }) =>
        $.run(
          AssignProduct.make({
            params: { book: book.id, line: line.id },
            payload:
              product === null
                ? { productId: null }
                : {
                    productId: product,
                    remember: $.model.remember && payeeId !== null,
                    applyToSimilar: $.model.similar,
                  },
          }).pipe(
            Command.match({
              onSuccess: () => ProductPickerMessage.Closed(),
              onFailure: (problem) => ProductPickerMessage.FailedWrite(describeFailure(problem)),
            }),
          ),
        ),
      ClickedCreate: ({ name }) =>
        $.run(
          CreateProduct.make(
            writeTo(book, {
              name,
              ...(line.unit !== null && { unit: line.unit }),
              ...(line.itemCategoryId !== null && { itemCategoryId: line.itemCategoryId }),
            }),
          ).pipe(
            Command.match({
              onSuccess: ({ id }) => ProductPickerMessage.PickedProduct({ product: id }),
              onFailure: (problem) => ProductPickerMessage.FailedWrite(describeFailure(problem)),
            }),
          ),
        ),
      ClickedReject: ({ product }) =>
        $.run(
          RejectAlias.make(writeTo(book, { productId: product, text: line.text, payeeId })).pipe(
            Command.match(reported(ProductPickerMessage.FailedWrite)),
          ),
        ),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { product } = h.props.line;

    return ControlledPopover(h, {
      key: "product",
      align: "start",
      class: "w-80",
      open: model.open,
      onOpen: ProductPickerMessage.Opened(),
      onClose: ProductPickerMessage.Closed(),
      trigger: (trigger) =>
        trigger({
          element: h.button
            .class(
              cn(
                "flex h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-1.5 text-left text-xs hover:border-input",
                product === null && "text-muted-foreground",
              ),
            )
            .attr("aria-label", product === null ? "Assign a product" : `Product: ${product}`)
            .children(
              Icon(h, Box, "size-3.5 shrink-0 opacity-60"),
              h.span.class("truncate").children(product ?? "Product…"),
            ),
        }),
      children: () => [Panel(h, model)],
    });
  },
});
