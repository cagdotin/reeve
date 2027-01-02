import { Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";

export const FailureSchema = Schema.Struct({
  message: Schema.String,
  reachedServer: Schema.Boolean,
});

export type Failure = typeof FailureSchema.Type;

const isClientError = Schema.is(HttpApiClientError.HttpApiClientError);

export const describeFailure = (problem: {
  readonly message: string;
  readonly userMessage?: string;
}): Failure => {
  if (!isClientError(problem)) {
    return { message: problem.userMessage ?? problem.message, reachedServer: true };
  }
  return problem.status === undefined
    ? { message: "Can't reach reeve", reachedServer: false }
    : { message: `reeve's answer could not be read: ${problem.message}`, reachedServer: true };
};
