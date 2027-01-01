import type { Book } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { LABEL, LabeledField, TextField } from "@reeve/ui/field";
import { FileDrop } from "@reeve/ui/file-drop";
import { Icon } from "@reeve/ui/icon";
import { ImagePlus, X } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { TryCreateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { day, money, parseMoney } from "#books/format";
import { goToRoute } from "#navigation";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { AppRoute } from "#routes";
import { fileKey, PHOTO_TYPES, withFiles } from "../photos.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { ReceiptSourceSchema } from "../source.ts";
import type { ReceiptSource } from "../source.ts";
import { StorePicker } from "./StorePicker.ts";

const FilesSchema = Schema.Array(Schema.instanceOf(File));

export const NewReceiptMessage = UiSchema.TaggedEnum({
  UpdatedStore: { store: Schema.String, payeeId: Schema.NullOr(Schema.String) },
  UpdatedDate: { date: Schema.String },
  UpdatedTotal: { total: Schema.String },
  ChoseFiles: { files: FilesSchema },
  ClickedRemoveFile: { key: Schema.String },
  RequestedSave: {},
  ClickedCancel: {},
  SucceededCreate: { receipt: Schema.String },
  FailedCreate: { message: Schema.String },
  CompletedPhotos: { receipt: Schema.String },
});

const DraftSchema = Schema.Struct({
  store: Schema.String,
  payeeId: Schema.NullOr(Schema.String),
  date: Schema.String,
  total: Schema.NullOr(Schema.String),
  files: FilesSchema,
});

type Draft = typeof DraftSchema.Type;

const draftOf = (source: ReceiptSource | null): Draft => ({
  store: source?.payee ?? "",
  payeeId: source?.payeeId ?? null,
  date: source?.date ?? today(),
  total: null,
  files: [],
});

const isEdited = (draft: Draft, source: ReceiptSource | null) => {
  const opened = draftOf(source);
  return (
    draft.store !== opened.store ||
    draft.date !== opened.date ||
    draft.total !== null ||
    draft.files.length > 0
  );
};

const totalText = (book: Book, source: ReceiptSource | null, { total }: Draft) =>
  total ?? (source === null ? "" : money(book, -source.amount));

const readTotal = (book: Book, text: string) => {
  const total = parseMoney(book, text);
  return total === 0 ? null : total;
};

const NewReceiptDefinition = Html.component({
  name: "NewReceipt",
  props: Schema.Struct({ source: Schema.NullOr(ReceiptSourceSchema) }),
  model: DraftSchema,
  message: NewReceiptMessage,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: (draft, { source }) => ({ dirty: isEdited(draft, source) }),
      onChange: ({ saveAsked }) => (saveAsked ? NewReceiptMessage.RequestedSave() : undefined),
    },
  },
  restore: false,
});

const Files = NewReceiptDefinition.fragment((h, files: readonly File[]) =>
  FileDrop(h, {
    key: "photos",
    accept: PHOTO_TYPES,
    variant: "outline",
    loading: h.reads.pane.saving,
    class: surfaceClass("placeholder", "grid w-full gap-1 p-3"),
    onFiles: (chosen) => NewReceiptMessage.ChoseFiles({ files: chosen }),
    children: (choose) => [
      ...files.map((file) =>
        h.div
          .key(fileKey(file))
          .class("flex items-center gap-2 text-sm")
          .children(
            h.span.class("min-w-0 flex-1 truncate").children(file.name),
            Button(h, { size: "icon-xs", variant: "ghost" })
              .attr("aria-label", `Leave out ${file.name}`)
              .on("click", NewReceiptMessage.ClickedRemoveFile({ key: fileKey(file) }))
              .children(Icon(h, X)),
          ),
      ),
      h.div
        .class("flex flex-wrap items-center gap-2 text-sm text-muted-foreground")
        .children(choose.children(Icon(h, ImagePlus), "Choose photos"), "or drop them here"),
    ],
  }),
);

export const NewReceiptNoDeps = NewReceiptDefinition.make({
  init: ($) => draftOf($.props.source),
  update: {
    UpdatedStore: ($, { payeeId, store }) => $.evolve({ payeeId, store }),
    UpdatedDate: ($, { date }) => $.evolve({ date }),
    UpdatedTotal: ($, { total }) => $.evolve({ total }),
    ChoseFiles: ($, { files }) => $.evolve({ files: () => withFiles($.model.files, files) }),
    ClickedRemoveFile: ($, { key }) =>
      $.evolve({ files: () => $.model.files.filter((file) => fileKey(file) !== key) }),
    RequestedSave: ($) => {
      const { book } = $.reads;
      const { source } = $.props;
      const { date, payeeId } = $.model;
      const store = $.model.store.trim();
      const total = readTotal(book, totalText(book, source, $.model));
      if (total === null) {
        return $.send(Pane, PaneMessage.FailedSave({ message: "Enter what the receipt came to." }));
      }
      return $.send(Pane, PaneMessage.StartedSave()).run(
        TryCreateReceipt.make(
          writeTo(book, {
            date,
            total,
            ...(payeeId === null ? store !== "" && { payee: store } : { payeeId }),
            ...(source !== null && { payments: [{ transactionId: source.transactionId }] }),
          }),
        ).pipe(
          Command.match({
            onSuccess: ({ receipt }) => NewReceiptMessage.SucceededCreate({ receipt: receipt.id }),
            onFailure: (problem) =>
              NewReceiptMessage.FailedCreate({ message: describeFailure(problem).message }),
          }),
        ),
      );
    },
    ClickedCancel: ($) => $.send(Pane, PaneMessage.CancelledEditor()),
    SucceededCreate: ($, { receipt }) =>
      $.run(
        AttachPhotos.make({ book: $.reads.book.id, receipt, files: $.model.files }).pipe(
          Command.map(() => NewReceiptMessage.CompletedPhotos({ receipt })),
        ),
      ),
    FailedCreate: ($, problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
    CompletedPhotos: ($, { receipt }) => {
      const saved = $.send(Pane, PaneMessage.SucceededSave());
      return $.reads.pane.asking
        ? saved
        : saved.run(goToRoute(AppRoute.Receipt({ params: { receipt } })));
    },
  },
  view: (h, draft) => {
    const { book, pane } = h.reads;
    const { source } = h.props;
    const formId = h.id("form");
    const text = totalText(book, source, draft);
    const payable = readTotal(book, text) !== null;
    return PaneFrame(h, {
      props: { title: "New receipt" },
      slots: {
        body: h.form
          .id(formId)
          .class("grid gap-4")
          .on("submit", NewReceiptMessage.RequestedSave())
          .children(
            source === null
              ? null
              : h.p
                  .class("text-sm text-muted-foreground")
                  .children(
                    `Paid by ${source.payee ?? "a transaction"}, ${day(book, source.date)}, ${money(book, -source.amount)}.`,
                  ),
            LabeledField(h, "Store", () =>
              StorePicker(h, {
                props: { value: draft.store, autofocus: true },
                onEmit: {
                  Updated: (event) =>
                    NewReceiptMessage.UpdatedStore({ store: event.text, payeeId: event.payeeId }),
                },
              }),
            ),
            h.div.class("grid grid-cols-2 gap-3").children(
              TextField(h, "Date", {
                type: "date",
                value: draft.date,
                onUpdate: (date) => NewReceiptMessage.UpdatedDate({ date }),
              }),
              TextField(h, "Total paid", {
                inputMode: "decimal",
                placeholder: money(book, 0),
                value: text,
                invalid: text !== "" && !payable,
                onUpdate: (total) => NewReceiptMessage.UpdatedTotal({ total }),
              }),
            ),
            h.div
              .class("grid gap-2")
              .attrs({ role: "group", "aria-label": "Photos" })
              .children(h.span.class(LABEL).children("Photos"), Files(h, draft.files)),
          ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", NewReceiptMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, { type: "submit", disabled: !payable, loading: pane.saving })
              .attr("form", formId)
              .children("Create receipt"),
          ],
        }),
      },
    });
  },
});

export const NewReceipt = NewReceiptNoDeps.pipe(Component.provide(AttachPhotos.layer));
