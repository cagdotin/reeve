import { Effect, Schema } from "effect";
import { Base64 } from "effect/encoding";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";
import { Toaster } from "@reeve/ui/toasts";
import { refreshesBook } from "#api/book-data";
import { orToast } from "#api/operation";
import { ReeveClient } from "#api/services/ReeveClient";

export class AttachPhotos extends Command.Service<AttachPhotos>()("receipts/AttachPhotos", {
  args: {
    book: Schema.String,
    receipt: Schema.String,
    files: Schema.Array(Schema.instanceOf(File)),
  },
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* attachPhotosLayer() {
      const client = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ book, files, receipt }) =>
        Effect.forEach(
          files,
          Effect.fnUntraced(function* attach(file: File) {
            const content = Base64.encode(yield* HtmlFiles.readAsBytes(file));
            yield* client.operations.attach_receipt_photo({
              params: { book, receipt },
              payload: {
                content,
                fileName: file.name,
                ...(file.type !== "" && { mimeType: file.type }),
              },
            });
          }),
          { discard: true },
        ).pipe(orToast(toaster));
    }),
  );
}
