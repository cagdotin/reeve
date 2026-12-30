import { Schema } from "effect";

export class StorageError extends Schema.TaggedError<StorageError>()(
  "StorageError",
  { message: Schema.String, cause: Schema.Defect() },
  { httpApiStatus: 500 },
) {}
