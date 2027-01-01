import type { OperationInput, OperationSuccess } from "../handler.ts";

export type ImportFileType = NonNullable<OperationInput<"preview_import">["fileType"]>;

export type ImportDateFormat = NonNullable<OperationInput<"preview_import">["dateFormat"]>;

export type ImportMapping = NonNullable<OperationSuccess<"preview_import">["mapping"]>;

export type ImportResult = Omit<OperationSuccess<"import_transactions">, "warning">;

export type ImportStatus = ImportResult["rows"][number]["status"];
