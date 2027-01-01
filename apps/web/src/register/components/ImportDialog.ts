import { Account } from "@reeve/contract";
import type { Book } from "@reeve/contract";
import { ImportPreview } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { Button } from "@reeve/ui/button";
import { Checkbox } from "@reeve/ui/checkbox";
import { cn } from "@reeve/ui/cn";
import { Dialog } from "@reeve/ui/dialog";
import { Label } from "@reeve/ui/field";
import { Icon } from "@reeve/ui/icon";
import { FileUp } from "@reeve/ui/icons";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { ChoiceSelect } from "@reeve/ui/select";
import { Spinner } from "@reeve/ui/spinner";
import { surfaceClass } from "@reeve/ui/surface";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { whenDone } from "#api/operation";
import { ImportTransactions } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { plural } from "#components/plural";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import {
  columnOf,
  dateOrders,
  duplicatesIn,
  errorWords,
  hasDateOrder,
  IMPORT_FIELDS,
  importedToast,
  ImportOptionsSchema,
  NO_COLUMN,
  rowsToImport,
  STATUS,
  withColumn,
} from "../import-file.ts";
import type { ImportOptions } from "../import-file.ts";
import { PreviewImport } from "../services/PreviewImport.ts";
import { BankFileSchema, ReadBankFile } from "../services/ReadBankFile.ts";

const ACCEPTED = ".csv,.tsv,.txt,.ofx,.qfx,.qif,.xml";

const ImportDialogMessage = UiSchema.TaggedEnum({
  ChoseFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  SucceededRead: { file: BankFileSchema },
  ChangedOptions: { options: ImportOptionsSchema },
  SucceededPreview: { preview: ImportPreview },
  ToggledRow: { index: Schema.Finite, included: Schema.Boolean },
  ClickedImport: {},
  SucceededImport: {
    added: Schema.Finite,
    updated: Schema.Finite,
    warning: Schema.NullOr(Schema.String),
  },
  Failed: FailureSchema.fields,
  Closed: {},
});

export const ImportDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const failed = (problem: { readonly message: string }) =>
  ImportDialogMessage.Failed(describeFailure(problem));

const ImportDialogDefinition = Html.component({
  name: "ImportDialog",
  props: Schema.Struct({ account: Account, open: Schema.Boolean }),
  model: Schema.Struct({
    file: Schema.NullOr(BankFileSchema),
    options: ImportOptionsSchema,
    preview: Schema.NullOr(ImportPreview),
    skipped: Schema.Array(Schema.Finite),
  }),
  message: ImportDialogMessage,
  events: ImportDialogEvents,
  reads: { book: OpenBook },
  restore: false,
});

const handles = ImportDialogDefinition.update(($) => $.model);

const previewing = (
  $: Parameters<typeof handles>[0],
  file: typeof BankFileSchema.Type,
  options: ImportOptions,
) =>
  $.evolve({ file, options }).run(
    PreviewImport.make(
      writeTo($.reads.book, {
        ...options,
        account: $.props.account.id,
        content: file.content,
        fileName: file.name,
      }),
    ).pipe(
      Command.match({
        onSuccess: (preview) => ImportDialogMessage.SucceededPreview({ preview }),
        onFailure: failed,
      }),
    ),
  );

const HEADINGS = ["Date", "Payee", "Notes", "Category", "Amount", "Status"] as const;

const previewRow = ImportDialogDefinition.fragment(
  (h, book: Book, row: ImportPreview["rows"][number], included: boolean) => {
    const status = row.status === null ? null : STATUS[row.status];
    return h.tr
      .key(String(row.index))
      .class(cn("border-t", !included && "opacity-50"))
      .children(
        h.td.class("h-[39px] p-2").children(
          Checkbox(h, {
            key: `include-${row.index}`,
            label: "Import this row",
            checked: included,
            onToggle: (next) =>
              ImportDialogMessage.ToggledRow({ index: row.index, included: next }),
          }),
        ),
        h.td.class("p-2 whitespace-nowrap").children(day(book, row.date)),
        h.td.class("max-w-48 truncate p-2").children(row.payee ?? ""),
        h.td.class("max-w-48 truncate p-2 text-muted-foreground").children(row.notes ?? ""),
        h.td.class("p-2").children(row.categoryName ?? ""),
        h.td.class("p-2 text-right").children(Money(h, book, { amount: row.amount })),
        h.td
          .class("p-2")
          .children(
            status === null ? null : Badge(h, { variant: status.variant }).children(status.label),
            row.mayBeHere
              ? Badge(h, { variant: "warning", class: "ml-1" }).children("May already be here")
              : null,
          ),
      );
  },
);

const dateOrder = ImportDialogDefinition.fragment(
  (h, preview: ImportPreview, options: ImportOptions) => {
    const isAsked = preview.dateFormatChoices.length > 0;
    return h.div.class(surfaceClass("inset", "flex flex-col gap-1 p-3 text-sm")).children(
      h.span.class("text-xs text-muted-foreground").children("Date order"),
      ChoiceSelect(h, {
        key: "date-order",
        label: "Date order",
        placeholder: "Choose…",
        class: "max-w-56",
        items: dateOrders(preview),
        value: preview.dateFormat,
        onPick: (dateFormat) =>
          ImportDialogMessage.ChangedOptions({ options: { ...options, dateFormat } }),
      }),
      isAsked
        ? h.p
            .class("text-xs text-warning-foreground")
            .children("The dates in this file fit more than one order. Choose the one it uses.")
        : null,
    );
  },
);

const mapping = ImportDialogDefinition.fragment(
  (h, preview: ImportPreview, options: ImportOptions) => {
    const columns = [
      { value: NO_COLUMN, label: "—" },
      ...preview.columns.map((column) => ({ value: column, label: column })),
    ];

    const flag = (key: "flipAmount" | "hasHeaderRow", label: string, fallback: boolean) =>
      Label(h, cn("font-normal", key === "hasHeaderRow" && "self-end")).children(
        Checkbox(h, {
          key,
          checked: options[key] ?? fallback,
          onToggle: (on) =>
            ImportDialogMessage.ChangedOptions({ options: { ...options, [key]: on } }),
        }),
        label,
      );

    return h.div
      .class(surfaceClass("inset", "grid grid-cols-2 gap-x-4 gap-y-2 p-3 text-sm sm:grid-cols-4"))
      .children(
        IMPORT_FIELDS.map((each) =>
          h.div
            .key(each.field)
            .class("flex flex-col gap-1")
            .children(
              h.span.class("text-xs text-muted-foreground").children(each.label),
              ChoiceSelect(h, {
                key: `column-${each.field}`,
                label: `${each.label} column`,
                items: columns,
                value: columnOf(options, preview, each),
                onPick: (value) =>
                  ImportDialogMessage.ChangedOptions({
                    options: withColumn(options, each.field, value),
                  }),
              }),
            ),
        ),
        flag("hasHeaderRow", "Header row", true),
        flag("flipAmount", "Flip amounts", false),
      );
  },
);

export const ImportDialog = ImportDialogDefinition.make({
  init: () => ({ file: null, options: {}, preview: null, skipped: [] }),
  update: ($, message) =>
    ImportDialogMessage.match(message, {
      ChoseFiles: ({ files: [file] }) =>
        file === undefined
          ? $.model
          : $.run(
              ReadBankFile.make({ file }).pipe(
                Command.match({
                  onSuccess: (read) => ImportDialogMessage.SucceededRead({ file: read }),
                  onFailure: failed,
                }),
              ),
            ),
      SucceededRead: ({ file }) => previewing($, file, {}),
      ChangedOptions: ({ options }) =>
        $.model.file === null ? $.model : previewing($, $.model.file, options),
      SucceededPreview: ({ preview }) => $.evolve({ preview, skipped: duplicatesIn(preview) }),
      ToggledRow: ({ included, index }) =>
        $.evolve({
          skipped: (skipped) =>
            included ? skipped.filter((each) => each !== index) : [...skipped, index],
        }),
      ClickedImport: () => {
        const { preview, skipped } = $.model;
        return preview === null
          ? $.model
          : $.run(
              ImportTransactions.make(
                writeTo($.reads.book, {
                  account: $.props.account.id,
                  rows: rowsToImport(preview, skipped),
                }),
              ).pipe(
                Command.map(
                  whenDone(({ added, updated, warning }) =>
                    ImportDialogMessage.SucceededImport({
                      added: added.length,
                      updated: updated.length,
                      warning,
                    }),
                  ),
                ),
              ),
            );
      },
      SucceededImport: ({ added, updated, warning }) =>
        $.run(Notify.make(importedToast(added, updated, warning))).emit(
          ImportDialogEvents.Closed(),
        ),
      Failed: (problem) => $.run(notifyFailure(problem)),
      Closed: () => $.emit(ImportDialogEvents.Closed()),
    }),
  view: (h, { file, options, preview, skipped }) => {
    const { account } = h.props;
    const { book } = h.reads;
    const count = (preview?.rows ?? []).filter(({ index }) => !skipped.includes(index)).length;
    const unread = preview === null ? null : errorWords(preview);
    return Dialog(h, {
      key: "import",
      open: h.props.open,
      class: "max-w-5xl",
      panelClass: "grid gap-4",
      title: `Import into ${account.name}`,
      description:
        "CSV, OFX, QFX, QIF or CAMT.053. Rows that match a transaction already in the account update it instead of adding a duplicate; rules run on every row.",
      onClose: ImportDialogMessage.Closed(),
      children: [
        h.label
          .class(
            surfaceClass(
              "placeholder",
              "flex cursor-pointer items-center gap-3 px-4 py-3 text-sm hover:bg-row-hover",
            ),
          )
          .children(
            Icon(h, FileUp, "size-5 text-muted-foreground"),
            h.span.class("flex-1").children(file?.name ?? "Choose a bank file…"),
            h.isRunning(PreviewImport) || h.isRunning(ReadBankFile) ? Spinner(h) : null,
            h.input
              .class("sr-only")
              .attrs({ type: "file", accept: ACCEPTED })
              .value("")
              .on("change", ({ files }) => ImportDialogMessage.ChoseFiles({ files })),
          ),
        preview?.fileType === "csv" ? mapping(h, preview, options) : null,
        preview !== null && hasDateOrder(preview) ? dateOrder(h, preview, options) : null,
        unread === null ? null : h.p.class("text-xs text-warning-foreground").children(unread),
        preview === null
          ? null
          : ScrollArea(h, {
              class: surfaceClass("inset", "h-[calc(var(--window-height)*0.45)]"),
            }).children(
              h.table.class("w-full text-sm").children(
                h.thead
                  .class("sticky top-0 bg-background text-left text-xs text-muted-foreground")
                  .children(
                    h.tr(
                      h.th
                        .key("Import")
                        .class("w-8 p-2")
                        .children(h.span.class("sr-only").children("Import")),
                      ...HEADINGS.map((heading) =>
                        h.th
                          .key(heading)
                          .class(cn("p-2", heading === "Amount" && "text-right"))
                          .children(heading),
                      ),
                    ),
                  ),
                h.tbody(
                  preview.rows.map((row) => previewRow(h, book, row, !skipped.includes(row.index))),
                ),
              ),
            ),
      ],
      footer: [
        Button(h, {
          disabled: count === 0,
          loading: h.isRunning(ImportTransactions),
        })
          .on("click", ImportDialogMessage.ClickedImport())
          .children(`Import ${plural(count, "transaction")}`),
      ],
    });
  },
});
