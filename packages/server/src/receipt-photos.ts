import { NotFound, StorageError, wireError } from "@reeve/contract";
import { Books, runOperation } from "@reeve/engine";
import { Effect, Predicate, Schema } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

export const RECEIPT_PHOTO_PATH = "/api/books/:book/receipt-photos/:id/file";

const STATUS = new Map([
  ["BookNotFound", 404],
  ["NotFound", 404],
  ["InvalidRequest", 400],
]);

const failure = (cause: unknown) => {
  const tag =
    Predicate.hasProperty(cause, "_tag") && Predicate.isString(cause._tag)
      ? cause._tag
      : "StorageError";

  const message = Predicate.hasProperty(cause, "message") ? String(cause.message) : String(cause);

  return HttpServerResponse.jsonUnsafe({ _tag: tag, message }, { status: STATUS.get(tag) ?? 500 });
};

const PhotoFile = Schema.Struct({
  path: Schema.String,
  mimeType: Schema.String,
  exists: Schema.Boolean,
}).annotate({ description: "The part of `get_receipt_photo` the file route serves." });

const decodePhotoFile = Schema.decodeUnknownEffect(PhotoFile);

const missingFile = (path: string) =>
  HttpServerResponse.jsonUnsafe(
    Schema.encodeSync(wireError(NotFound))(
      new NotFound({ entity: "receipt photo file", id: path }),
    ),
    { status: 404 },
  );

export const receiptPhotoRoute = HttpRouter.add(
  "GET",
  RECEIPT_PHOTO_PATH,
  Effect.gen(function* receiptPhotoFile() {
    const { book, id } = yield* HttpRouter.params;
    const books = yield* Books;

    const answer = yield* runOperation("get_receipt_photo", { book, id }).pipe(
      Effect.provideService(Books, books),
    );

    const photo = yield* decodePhotoFile(answer).pipe(
      Effect.mapError((cause) => new StorageError({ message: cause.message, cause })),
    );

    if (!photo.exists) {
      return missingFile(photo.path);
    }

    return yield* HttpServerResponse.file(photo.path, {
      contentType: photo.mimeType,
      headers: { "cache-control": "private, max-age=31536000, immutable" },
    });
  }).pipe(Effect.match({ onFailure: failure, onSuccess: (response) => response })),
);
