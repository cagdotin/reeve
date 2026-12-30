import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { isLoaded } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import { deleteConsequences, deleteFacts } from "../deletion.ts";
import { ListAliases } from "../queries/ListAliases.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { ProductActivity } from "../queries/ProductActivity.ts";
import { countOf, ProductRefsSchema } from "../request.ts";
import { DeleteProducts } from "../services/DeleteProducts.ts";

const DeleteProductsMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  SucceededDelete: {},
  FailedDelete: FailureSchema.fields,
});

export const DeleteProductsEvents = UiSchema.TaggedEnum({ Closed: {}, Deleted: {} });

export const DeleteProductsDialog = Html.component({
  name: "DeleteProductsDialog",
  props: Schema.Struct({ products: ProductRefsSchema }),
  model: Schema.Null,
  message: DeleteProductsMessage,
  events: DeleteProductsEvents,
  reads: { book: OpenBook },
  queries: {
    aliases: { query: ListAliases, args: ({ reads }) => inBook(reads.book, {}) },
    activity: { query: ProductActivity, args: ({ reads }) => inBook(reads.book, {}) },
    categories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteProducts.make({
          book: $.reads.book.id,
          ids: $.props.products.map(({ id }) => id),
        }).pipe(
          Command.match({
            onSuccess: () => DeleteProductsMessage.SucceededDelete(),
            onFailure: (problem) => DeleteProductsMessage.FailedDelete(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.emit(DeleteProductsEvents.Closed()),
    SucceededDelete: ($) => $.emit(DeleteProductsEvents.Deleted()),
    FailedDelete: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { products } = h.props;
    const { activity } = h.queries;
    const ids = products.map(({ id }) => id);
    const them = products.length === 1 ? "it" : "them";

    const consequences = AsyncResult.match(activity, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) =>
        deleteConsequences({
          ...deleteFacts(
            value.products,
            ids,
            new Map(
              AsyncResult.getOrElse(h.queries.categories, () => []).map(({ id, name }) => [
                id,
                name,
              ]),
            ),
          ),
          aliases: AsyncResult.getOrElse(h.queries.aliases, () => []).filter(({ productId }) =>
            ids.includes(productId),
          ).length,
          autoApply: h.reads.book.settings.autoApplyReceipts,
        }),
    });

    return Dialog(h, {
      key: "delete-products",
      open: true,
      class: "max-w-md",
      title: `Delete ${countOf(products)}?`,
      description: `${products.length > 1 ? "Each is its own step to undo. " : ""}To keep the history but stop offering ${them}, archive ${them} instead.`,
      onClose: DeleteProductsMessage.Closed(),
      children: [
        h.ul
          .class("grid list-disc gap-1.5 ps-4 text-[13px]")
          .children(consequences.map((line) => h.li.key(line).children(line))),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteProductsMessage.Closed())
          .children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: !isLoaded(activity),
          loading: h.isRunning(DeleteProducts),
        })
          .on("click", DeleteProductsMessage.ClickedDelete())
          .children("Delete"),
      ],
    });
  },
});
