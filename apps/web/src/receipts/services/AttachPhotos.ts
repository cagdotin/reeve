import { Effect, Schema } from "effect";
import { Base64 } from "effect/encoding";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";
import { Toaster } from "@reeve/ui/toasts";
import { refreshesBook } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { ReeveClient } from "#api/services/ReeveClient";
import { showToast } from "#toasts/services/Notify";
import { refusalToast } from "../photos.ts";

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
      return Effect.fnUntraced(function* attachPhotos({ book, files, receipt }) {
        const answers = yield* Effect.all(
          files.map((file) =>
            HtmlFiles.readAsBytes(file).pipe(
              Effect.flatMap((bytes) =>
                client.operations.attach_receipt_photo({
                  params: { book, receipt },
                  payload: { content: Base64.encode(bytes), fileName: file.name },
                }),
              ),
              Effect.match({
                onSuccess: () => null,
                onFailure: (problem) => ({
                  name: file.name,
                  reason: describeFailure(problem).message,
                }),
              }),
            ),
          ),
        );
        const toast = refusalToast(answers.filter((answer) => answer !== null));
        if (toast !== null) {
          yield* showToast(toaster, toast);
        }
      });
    }),
  );
}
