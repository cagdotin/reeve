import { Effect, Schema } from "effect";
import { Base64 } from "effect/encoding";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";
import { PhotoRefused, refused } from "./PhotoRefused.ts";

export class AttachPhotos extends Command.Service<AttachPhotos>()("receipts/AttachPhotos", {
  args: {
    book: Schema.String,
    receipt: Schema.String,
    files: Schema.Array(Schema.instanceOf(File)),
  },
  error: PhotoRefused,
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* attachPhotosLayer() {
      const client = yield* ReeveClient;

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
        ).pipe(Effect.mapError(refused));
    }),
  );
}
