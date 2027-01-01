import { Receipt } from "@reeve/contract/catalog";
import type { ReceiptPhoto } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { FileDrop } from "@reeve/ui/file-drop";
import { Icon } from "@reeve/ui/icon";
import { FileText, ImagePlus, Trash2 } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { DeletePhoto } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { isShownImage, photoUrl } from "../measures.ts";
import { PHOTO_TYPES } from "../photos.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { PhotoZoom } from "./PhotoZoom.ts";

const PhotosMessage = UiSchema.TaggedEnum({
  PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedThumbnail: { index: Schema.Finite },
  ClickedPhoto: {},
  ClosedZoom: {},
  ClickedDelete: { id: Schema.String },
});

const PhotosDefinition = Html.component({
  name: "Photos",
  props: Schema.Struct({ receipt: Receipt }),
  model: Schema.Struct({ shown: Schema.Finite, zoomed: Schema.Boolean }),
  message: PhotosMessage,
  reads: { book: OpenBook },
});

const Shown = PhotosDefinition.fragment((h, photo: ReceiptPhoto) => {
  const url = photoUrl(h.reads.book.id, photo.id);
  return h.div
    .class(surfaceClass("inset", "group/photo relative overflow-hidden bg-muted/30"))
    .children(
      isShownImage(photo.mimeType) && photo.exists
        ? Pressable(h, "bare", "block w-full cursor-zoom-in")
            .on("click", PhotosMessage.ClickedPhoto())
            .children(
              h.img
                .class(
                  "max-h-[calc(var(--window-height)-11rem)] w-full object-contain @max-5xl:max-h-[calc(var(--window-height)*0.45)]",
                )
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
    Pressable(
      h,
      "bare",
      cn(surfaceClass("inset", "size-12 overflow-hidden bg-muted/30"), shown && "ring-2 ring-ring"),
    )
      .key(photo.id)
      .attrs({ "aria-label": `Show ${photo.fileName}` })
      .on("click", PhotosMessage.ClickedThumbnail({ index }))
      .children(
        isShownImage(photo.mimeType)
          ? h.img
              .class("size-full object-cover")
              .attrs({ src: photoUrl(h.reads.book.id, photo.id), alt: "" })
          : Icon(h, FileText, "m-auto size-4 text-muted-foreground"),
      ),
);

export const Photos = PhotosDefinition.make({
  init: () => ({ shown: 0, zoomed: false }),
  update: {
    PickedFiles: ($, { files }) =>
      $.run(
        AttachPhotos.make({
          book: $.reads.book.id,
          receipt: $.props.receipt.id,
          files,
        }).pipe(Command.asNoop),
      ),
    ClickedThumbnail: ($, { index }) => $.evolve({ shown: index }),
    ClickedPhoto: ($) => $.evolve({ zoomed: true }),
    ClosedZoom: ($) => $.evolve({ zoomed: false }),
    ClickedDelete: ($, { id }) =>
      $.run(DeletePhoto.make({ params: { book: $.reads.book.id, id } }).pipe(Command.asNoop)),
  },
  view: (h, model) => {
    const { photos } = h.props.receipt;
    const index = Math.min(model.shown, photos.length - 1);
    const photo = photos[index];
    const dropping = {
      key: "photos",
      accept: PHOTO_TYPES,
      variant: "ghost" as const,
      loading: h.isRunning(AttachPhotos),
      onFiles: (files: readonly File[]) => PhotosMessage.PickedFiles({ files }),
    };
    const words = [Icon(h, ImagePlus), "Add photos"];
    if (photo === undefined) {
      return FileDrop(h, {
        ...dropping,
        class: surfaceClass(
          "placeholder",
          "flex items-center gap-2 p-3 text-sm text-muted-foreground",
        ),
        children: (choose) => [
          h.span.class("flex-1").children("No photo yet. Drop one here."),
          choose.children(...words),
        ],
      });
    }

    return h.section
      .class("min-w-0")
      .attr("aria-label", "Photo")
      .children(
        FileDrop(h, {
          ...dropping,
          class: surfaceClass("card", "grid gap-2 p-3"),
          children: (choose) => [
            h.div
              .class("flex items-center gap-2")
              .children(
                h.span
                  .class("flex-1 text-sm font-medium")
                  .children(photos.length === 1 ? "Photo" : `${photos.length} photos`),
                choose.children(...words),
              ),
            Shown(h, photo),
            photos.length === 1
              ? null
              : h.div
                  .class("flex flex-wrap gap-1.5")
                  .children(
                    photos.map((each, at) =>
                      Thumbnail(h, each, { index: at, shown: at === index }),
                    ),
                  ),
            model.zoomed
              ? PhotoZoom(h, {
                  key: photo.id,
                  props: { name: photo.fileName, url: photoUrl(h.reads.book.id, photo.id) },
                  onEmit: { Closed: () => PhotosMessage.ClosedZoom() },
                })
              : null,
          ],
        }),
      );
  },
});
