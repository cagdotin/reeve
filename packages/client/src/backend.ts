import {
  BankError,
  BookNotFound,
  InvalidRequest,
  NotFound,
  ServerMismatch,
  ServerUnavailable,
  StorageError,
} from "@reeve/contract";
import type { Operation, OperationInput } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { Effect } from "effect";

const ClientErrorSchema = Schema.Union([
  BookNotFound,
  NotFound,
  InvalidRequest,
  StorageError,
  ServerMismatch,
  ServerUnavailable,
  BankError,
]).annotate({ description: "Every way a call through a connection can fail, in either mode." });

export type ClientError = typeof ClientErrorSchema.Type;

export const isClientError = Schema.is(ClientErrorSchema);

export interface Backend {
  readonly run: (
    name: string,
    operation: Operation,
    input: OperationInput,
  ) => Effect.Effect<unknown, ClientError>;
}
