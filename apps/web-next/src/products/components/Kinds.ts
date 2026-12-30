import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ProductSummary } from "@reeve/contract/catalog";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { X } from "@reeve/ui-next/icons";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { UpdateProduct } from "../services/UpdateProduct.ts";

const KindsMessage = UiSchema.TaggedEnum({
  MovedKind: { id: Schema.String, parentId: Schema.NullOr(Schema.String) },
  FailedMove: FailureSchema.fields,
});

export const Kinds = Html.component({
  name: "Kinds",
  props: Schema.Struct({
    product: Schema.String,
    kinds: ProductSummary.fields.kinds,
    candidates: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
  }),
  model: Schema.Null,
  message: KindsMessage,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    MovedKind: ($, { id, parentId }) =>
      $.run(
        UpdateProduct.make({ params: { book: $.reads.book.id, id }, payload: { parentId } }).pipe(
          Command.match(reported(KindsMessage.FailedMove)),
        ),
      ),
    FailedMove: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { candidates, kinds, product } = h.props;

    return h.div.class("grid gap-1").children(
      kinds.length === 0
        ? h.p
            .class("px-1.5 py-1 text-xs text-muted-foreground")
            .children(
              "Nothing is a kind of it. Oat drink can be a kind of Milk: the prices and spending here take it in.",
            )
        : h.ul.class("grid gap-px").children(
            kinds.map(({ archived, id, name, purchases, spent }) =>
              h.li
                .key(id)
                .class(
                  "group/kind flex h-7 items-center gap-2 rounded-md px-1.5 text-xs hover:bg-accent",
                )
                .children(
                  h.a
                    .class(
                      cn(
                        "min-w-0 flex-1 truncate hover:underline",
                        archived && "text-muted-foreground",
                      ),
                    )
                    .attr("href", AppRoute.Product.href({ params: { product: id } }))
                    .children(name),
                  h.span
                    .class("shrink-0 text-muted-foreground tabular-nums")
                    .children(`${purchases} · ${money(h.reads.book, spent)}`),
                  Button(h, {
                    size: "icon-xs",
                    variant: "ghost",
                    class:
                      "opacity-0 group-focus-within/kind:opacity-100 group-hover/kind:opacity-100 max-md:opacity-100",
                  })
                    .attrs({
                      "aria-label": `Take ${name} out`,
                      title: "It stays a product, no longer a kind of this one",
                    })
                    .on("click", KindsMessage.MovedKind({ id, parentId: null }))
                    .children(Icon(h, X)),
                ),
            ),
          ),
      candidates.length === 0
        ? null
        : ChoiceSelect(h, {
            props: { items: candidates, value: null, placeholder: "Add a kind…" },
            onEmit: {
              Picked: ({ value }) => KindsMessage.MovedKind({ id: value, parentId: product }),
            },
          }),
    );
  },
});
