import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { itemCategoryItems } from "#receipts/measures";
import { notifyFailure } from "#toasts/services/Notify";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { countOf, ProductRefsSchema } from "../request.ts";
import { ChangeProducts } from "../services/ChangeProducts.ts";

const NONE = "none";

const CategorizeMessage = UiSchema.TaggedEnum({
  PickedCategory: { category: Schema.String },
  ClickedSet: {},
  Closed: {},
  SucceededSet: {},
  FailedSet: FailureSchema.fields,
});

export const CategorizeEvents = UiSchema.TaggedEnum({ Closed: {}, Categorized: {} });

export const CategorizeProductsDialog = Html.component({
  name: "CategorizeProductsDialog",
  props: Schema.Struct({ products: ProductRefsSchema }),
  model: Schema.Struct({ category: Schema.NullOr(Schema.String) }),
  message: CategorizeMessage,
  events: CategorizeEvents,
  reads: { book: OpenBook },
  queries: {
    categories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
}).make({
  init: () => ({ category: null }),
  update: {
    PickedCategory: ($, { category }) => $.evolve({ category }),
    ClickedSet: ($) => {
      const { category } = $.model;

      return category === null
        ? $.model
        : $.run(
            ChangeProducts.make({
              book: $.reads.book.id,
              ids: $.props.products.map(({ id }) => id),
              change: { itemCategoryId: category === NONE ? null : category },
            }).pipe(
              Command.match({
                onSuccess: () => CategorizeMessage.SucceededSet(),
                onFailure: (problem) => CategorizeMessage.FailedSet(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(CategorizeEvents.Closed()),
    SucceededSet: ($) => $.emit(CategorizeEvents.Categorized()),
    FailedSet: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { category }) =>
    Dialog(h, {
      key: "categorize-products",
      open: true,
      class: "max-w-sm",
      title: `Item category of ${countOf(h.props.products)}`,
      description: "Their kinds and lines without one of their own take it too.",
      onClose: CategorizeMessage.Closed(),
      children: [
        ChoiceSelect(h, {
          props: {
            placeholder: "Item category…",
            value: category,
            items: [
              { value: NONE, label: "None" },
              ...itemCategoryItems(AsyncResult.getOrElse(h.queries.categories, () => [])),
            ],
          },
          onEmit: { Picked: ({ value }) => CategorizeMessage.PickedCategory({ category: value }) },
        }),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", CategorizeMessage.Closed()).children("Cancel"),
        Button(h, { disabled: category === null, loading: h.isRunning(ChangeProducts) })
          .on("click", CategorizeMessage.ClickedSet())
          .children("Set"),
      ],
    }),
});
