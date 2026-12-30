import { Receipt } from "@reeve/contract/catalog";
import type { ReceiptPhoto } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { FileText, ImagePlus, Trash2 } from "@reeve/ui-next/icons";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { photoUrl } from "../measures.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { DeletePhoto } from "../services/DeletePhoto.ts";
import { PhotoZoom } from "./PhotoZoom.ts";

const PhotosMessage = UiSchema.TaggedEnum({
  ClickedAdd: {},
  PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedThumbnail: { index: Schema.Finite },
  ClickedPhoto: {},
  ClosedZoom: {},
  ClickedDelete: { id: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const PhotosDefinition = Html.component({
  name: "Photos",
  props: Schema.Struct({ receipt: Receipt }),
  model: Schema.Struct({ shown: Schema.Finite, zoomed: Schema.Boolean }),
  message: PhotosMessage,
  reads: { book: OpenBook },
});

const PhotoFile = Html.ref("PhotoFile", "input");

const isImage = ({ mimeType }: ReceiptPhoto) => mimeType.startsWith("image/");

const AddPhoto = PhotosDefinition.fragment((h) =>
  h.div.class("contents").children(
    Button(h, { variant: "ghost", loading: h.isRunning(AttachPhotos) })
      .on("click", PhotosMessage.ClickedAdd())
      .children(Icon(h, ImagePlus), "Add photo"),
    h.input
      .ref(PhotoFile)
      .class("hidden")
      .attrs({
        type: "file",
        accept: "image/*,application/pdf",
        multiple: "",
        "aria-label": "Photo file",
      })
      .value("")
      .on("change", ({ files }) => PhotosMessage.PickedFiles({ files })),
  ),
);

const Shown = PhotosDefinition.fragment((h, photo: ReceiptPhoto) => {
  const url = photoUrl(h.reads.book.id, photo.id);

  return h.div.class("group/photo relative overflow-hidden rounded-lg border bg-muted/30").children(
    isImage(photo) && photo.exists
      ? h.button
          .class("block w-full cursor-zoom-in")
          .attr("type", "button")
          .on("click", PhotosMessage.ClickedPhoto())
          .children(
            h.img
              .class("max-h-[calc(100svh-11rem)] w-full object-contain @max-5xl:max-h-[45svh]")
              .attrs({ src: url, alt: photo.fileName }),
          )
      : h.a
          .class(
            "flex h-32 flex-col items-center justify-center gap-2 text-xs text-muted-foreground hover:underline",
          )
          .attrs({ href: url, target: "_blank", rel: "noreferrer" })
          .children(
            Icon(h, FileText, "size-6"),
            photo.exists ? photo.fileName : `${photo.fileName} is missing from the folder`,
          ),
    Button(h, {
      size: "icon",
      variant: "outline",
      class:
        "absolute end-2 top-2 opacity-0 group-hover/photo:opacity-100 focus-visible:opacity-100 max-md:opacity-100",
    })
      .attr("aria-label", "Delete photo")
      .on("click", PhotosMessage.ClickedDelete({ id: photo.id }))
      .children(Icon(h, Trash2)),
  );
});

const Thumbnail = PhotosDefinition.fragment(
  (h, photo: ReceiptPhoto, { index, shown }: { index: number; shown: boolean }) =>
    h.button
      .key(photo.id)
      .class(
        cn(
          "size-12 cursor-pointer overflow-hidden rounded-md border bg-muted/30",
          shown && "ring-2 ring-ring",
        ),
      )
      .attrs({ type: "button", "aria-label": `Show ${photo.fileName}` })
      .on("click", PhotosMessage.ClickedThumbnail({ index }))
      .children(
        isImage(photo)
          ? h.img
              .class("size-full object-cover")
              .attrs({ src: photoUrl(h.reads.book.id, photo.id), alt: "" })
          : Icon(h, FileText, "m-auto size-4 text-muted-foreground"),
      ),
);

const failed = Command.match(reported(PhotosMessage.FailedWrite));

export const Photos = PhotosDefinition.make({
  init: () => ({ shown: 0, zoomed: false }),
  update: {
    ClickedAdd: ($) => $.run(HtmlCommand.showPicker(PhotoFile, () => Component.noop)),
    PickedFiles: ($, { files }) =>
      files.length === 0
        ? $.model
        : $.run(
            AttachPhotos.make({
              book: $.reads.book.id,
              receipt: $.props.receipt.id,
              files,
            }).pipe(failed),
          ),
    ClickedThumbnail: ($, { index }) => $.evolve({ shown: index }),
    ClickedPhoto: ($) => $.evolve({ zoomed: true }),
    ClosedZoom: ($) => $.evolve({ zoomed: false }),
    ClickedDelete: ($, { id }) =>
      $.run(DeletePhoto.make({ params: { book: $.reads.book.id, id } }).pipe(failed)),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { photos } = h.props.receipt;
    const index = Math.min(model.shown, photos.length - 1);
    const photo = photos[index];

    if (photo === undefined) {
      return h.div
        .class("flex items-center gap-2 border-t pt-2 text-xs text-muted-foreground")
        .children(h.span.class("flex-1").children("No photo of this receipt."), AddPhoto(h));
    }

    return h.section
      .class("grid gap-2 rounded-xl border bg-card p-3")
      .attr("aria-label", "Photo")
      .children(
        h.div
          .class("flex items-center gap-2")
          .children(
            h.span
              .class("flex-1 text-[13px] font-medium")
              .children(photos.length === 1 ? "Photo" : `${photos.length} photos`),
            AddPhoto(h),
          ),
        Shown(h, photo),
        photos.length === 1
          ? null
          : h.div
              .class("flex flex-wrap gap-1.5")
              .children(
                photos.map((each, at) => Thumbnail(h, each, { index: at, shown: at === index })),
              ),
        model.zoomed
          ? PhotoZoom(h, {
              key: photo.id,
              props: { name: photo.fileName, url: photoUrl(h.reads.book.id, photo.id) },
              onEmit: { Closed: () => PhotosMessage.ClosedZoom() },
            })
          : null,
      );
  },
});
