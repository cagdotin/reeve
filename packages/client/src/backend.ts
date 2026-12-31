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
import { Predicate, Schema } from "effect";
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

export const errorCode = (cause: unknown): string | undefined =>
  Predicate.hasProperty(cause, "cause") &&
  Predicate.hasProperty(cause.cause, "code") &&
  Predicate.isString(cause.cause.code)
    ? cause.cause.code
    : undefined;

export interface Backend {
  readonly run: (
    name: string,
    operation: Operation,
    input: OperationInput,
  ) => Effect.Effect<unknown, ClientError>;
}
