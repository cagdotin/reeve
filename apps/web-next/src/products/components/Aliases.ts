import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ProductAlias } from "@reeve/contract/catalog";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Ban, Plus, Trash2 } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { ControlledPopover } from "@reeve/ui-next/popover";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateAlias } from "../services/CreateAlias.ts";
import { DeleteAlias } from "../services/DeleteAlias.ts";
import { RejectAlias } from "../services/RejectAlias.ts";

const ANY = "any";

const AliasesMessage = UiSchema.TaggedEnum({
  OpenedForm: {},
  ClosedForm: {},
  UpdatedText: { text: Schema.String },
  UpdatedCode: { code: Schema.String },
  PickedStore: { store: Schema.String },
  Submitted: {},
  SucceededCreate: {},
  ClickedReject: { alias: ProductAlias },
  ClickedDelete: { id: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const AliasesDefinition = Html.component({
  name: "Aliases",
  props: Schema.Struct({
    product: Schema.String,
    aliases: Schema.Array(ProductAlias),
    stores: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    text: Schema.String,
    code: Schema.String,
    store: Schema.String,
  }),
  message: AliasesMessage,
  reads: { book: OpenBook },
});

const AliasRow = AliasesDefinition.fragment((h, alias: ProductAlias) => {
  const { code, id, payee, rejected, text } = alias;

  return h.li
    .key(id)
    .class("group/alias flex h-7 items-center gap-2 rounded-md px-1.5 text-xs hover:bg-accent")
    .children(
      h.span
        .class("min-w-0 flex-1 truncate")
        .attr("title", text)
        .children(
          h.span.class(cn(rejected && "text-muted-foreground line-through")).children(text),
          code === null
            ? null
            : h.span.class("ms-1.5 font-mono text-muted-foreground").children(code),
        ),
      h.span
        .class("max-w-24 shrink-0 truncate text-muted-foreground")
        .children(`${rejected ? "Rejected · " : ""}${payee ?? "Any store"}`),
      h.span
        .class(
          "flex shrink-0 items-center opacity-0 group-focus-within/alias:opacity-100 group-hover/alias:opacity-100 max-md:opacity-100",
        )
        .children(
          rejected
            ? null
            : Button(h, { size: "icon-xs", variant: "ghost" })
                .key("reject")
                .attrs({
                  "aria-label": `Reject ${text}`,
                  title: "Not this product: never fill it in or suggest it for this text",
                })
                .on("click", AliasesMessage.ClickedReject({ alias }))
                .children(Icon(h, Ban)),
          Button(h, { size: "icon-xs", variant: "ghost" })
            .key("delete")
            .attr("aria-label", `Delete ${text}`)
            .on("click", AliasesMessage.ClickedDelete({ id }))
            .children(Icon(h, Trash2)),
        ),
    );
});

const EMPTY = { open: false, text: "", code: "", store: ANY };

const failed = Command.match(reported(AliasesMessage.FailedWrite));

export const Aliases = AliasesDefinition.make({
  init: () => EMPTY,
  update: ($, message) => {
    const { book } = $.reads;
    const { product } = $.props;

    return AliasesMessage.match(message, {
      OpenedForm: () => $.evolve({ open: true }),
      ClosedForm: () => $.evolve({ open: false }),
      UpdatedText: ({ text }) => $.evolve({ text }),
      UpdatedCode: ({ code }) => $.evolve({ code }),
      PickedStore: ({ store }) => $.evolve({ store }),
      Submitted: () => {
        const text = $.model.text.trim();
        const code = $.model.code.trim();
        const { store } = $.model;

        return text === ""
          ? $.model
          : $.run(
              CreateAlias.make(
                writeTo(book, {
                  productId: product,
                  text,
                  ...(store !== ANY && { payeeId: store }),
                  ...(code !== "" && { code }),
                }),
              ).pipe(
                Command.match({
                  onSuccess: () => AliasesMessage.SucceededCreate(),
                  onFailure: (problem) => AliasesMessage.FailedWrite(describeFailure(problem)),
                }),
              ),
            );
      },
      SucceededCreate: () => $.evolve({ open: false, text: "", code: "" }),
      ClickedReject: ({ alias: { code, payeeId, productId, text } }) =>
        $.run(RejectAlias.make(writeTo(book, { code, payeeId, productId, text })).pipe(failed)),
      ClickedDelete: ({ id }) =>
        $.run(DeleteAlias.make({ params: { book: book.id, id } }).pipe(failed)),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, { code, open, store, text }) => {
    const { aliases, stores } = h.props;

    return h.div.class("grid gap-1").children(
      aliases.length === 0
        ? h.p
            .class("px-1.5 py-1 text-xs text-muted-foreground")
            .children(
              "No aliases yet. Assigning the product to a line with “Remember for this store” adds one.",
            )
        : h.ul.class("grid gap-px").children(aliases.map((alias) => AliasRow(h, alias))),
      h.div.class("flex justify-end").children(
        ControlledPopover(h, {
          key: "add-alias",
          align: "end",
          class: "w-72 p-4",
          open,
          onOpen: AliasesMessage.OpenedForm(),
          onClose: AliasesMessage.ClosedForm(),
          trigger: (trigger) =>
            trigger({
              element: Button(h, { variant: "ghost" }).children(Icon(h, Plus), "Add alias"),
            }),
          children: () => [
            h.form
              .class("grid w-full gap-2")
              .on("submit", AliasesMessage.Submitted())
              .children(
                TextInput(h, {
                  autofocus: true,
                  label: "Alias text",
                  placeholder: "As the receipt prints it",
                  value: text,
                  onUpdate: (value) => AliasesMessage.UpdatedText({ text: value }),
                }),
                TextInput(h, {
                  label: "Alias code",
                  placeholder: "Article code, if any",
                  value: code,
                  onUpdate: (value) => AliasesMessage.UpdatedCode({ code: value }),
                }),
                ChoiceSelect(h, {
                  props: { items: [{ value: ANY, label: "Any store" }, ...stores], value: store },
                  onEmit: { Picked: ({ value }) => AliasesMessage.PickedStore({ store: value }) },
                }),
                Button(h, {
                  type: "submit",
                  disabled: text.trim() === "",
                  loading: h.isRunning(CreateAlias),
                }).children("Add"),
              ),
          ],
        }),
      ),
    );
  },
});
