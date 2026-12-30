import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { ALL_PRODUCTS, ListProducts } from "../queries/ListProducts.ts";
import { ProductRefsSchema } from "../request.ts";
import { MergeProducts } from "../services/MergeProducts.ts";
import { mergeClash, withKinds } from "../tree.ts";

const MergeProductsMessage = UiSchema.TaggedEnum({
  PickedTarget: { product: Schema.String },
  ClickedMerge: {},
  Closed: {},
  SucceededMerge: { product: Schema.String },
  FailedMerge: FailureSchema.fields,
});

export const MergeProductsEvents = UiSchema.TaggedEnum({ Closed: {} });

const choiceOf = ({ id, name }: { readonly id: string; readonly name: string }) => ({
  value: id,
  label: name,
});

export const MergeProductsDialog = Html.component({
  name: "MergeProductsDialog",
  props: Schema.Struct({ products: ProductRefsSchema }),
  model: Schema.Struct({ target: Schema.NullOr(Schema.String) }),
  message: MergeProductsMessage,
  events: MergeProductsEvents,
  reads: { book: OpenBook },
  queries: {
    everyone: {
      query: ListProducts,
      args: ({ reads }) => inBook(reads.book, { limit: ALL_PRODUCTS }),
    },
  },
}).make({
  init: () => ({ target: null }),
  update: {
    PickedTarget: ($, { product }) => $.evolve({ target: product }),
    ClickedMerge: ($) => {
      const { target } = $.model;

      return target === null
        ? $.model
        : $.run(
            MergeProducts.make(
              writeTo($.reads.book, {
                target,
                merge: $.props.products.flatMap(({ id }) => (id === target ? [] : [id])),
              }),
            ).pipe(
              Command.match({
                onSuccess: ({ id }) => MergeProductsMessage.SucceededMerge({ product: id }),
                onFailure: (problem) => MergeProductsMessage.FailedMerge(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(MergeProductsEvents.Closed()),
    SucceededMerge: ($, { product }) =>
      $.emit(MergeProductsEvents.Closed()).run(
        goToRoute(AppRoute.Product({ params: { product } })),
      ),
    FailedMerge: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { target }) => {
    const { products } = h.props;
    const all = AsyncResult.getOrElse(h.queries.everyone, () => ({ products: [], total: 0 }));
    const only = products.length === 1 ? products[0] : undefined;
    const blocked = only === undefined ? new Set<string>() : withKinds(all.products, only.id);
    const picked = new Set(products.map(({ id }) => id));
    const kept = all.products.find(({ id }) => id === target);

    const clashes =
      kept !== undefined &&
      mergeClash(
        products.flatMap(({ id, unit }) => (id === target ? [] : [unit])),
        kept.unit,
      );

    return Dialog(h, {
      key: "merge-products",
      open: true,
      class: "max-w-sm",
      panelClass: "grid gap-2",
      title: `Merge ${only?.name ?? `${products.length} products`}`,
      description:
        only === undefined
          ? "Their purchases, aliases and the products under them move to the one you pick, and the others are deleted."
          : `Its purchases, aliases and the products under it move to the product you pick, and ${only.name} is deleted.`,
      onClose: MergeProductsMessage.Closed(),
      children: [
        ChoiceSelect(h, {
          props: {
            placeholder: "Merge into…",
            value: target,
            items: [
              ...(only === undefined ? products.map(choiceOf) : []),
              ...all.products.flatMap((each) =>
                picked.has(each.id) || blocked.has(each.id) ? [] : [choiceOf(each)],
              ),
            ],
          },
          onEmit: {
            Picked: ({ value }) => MergeProductsMessage.PickedTarget({ product: value }),
          },
        }),
        clashes
          ? h.p
              .class("text-xs text-muted-foreground")
              .children(
                `${kept.name} compares prices per ${UNIT_LABELS[kept.unit]}, a different kind of unit. Lines it cannot measure keep their amounts but have no unit price.`,
              )
          : null,
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", MergeProductsMessage.Closed())
          .children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: target === null,
          loading: h.isRunning(MergeProducts),
        })
          .on("click", MergeProductsMessage.ClickedMerge())
          .children("Merge"),
      ],
    });
  },
});
