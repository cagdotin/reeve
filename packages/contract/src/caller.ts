import { Effect, Schema } from "effect";
import { InvalidRequest } from "./errors/invalid-request.ts";

export const CALLER_HEADER = "x-reeve-caller";

const CALLER_LENGTH = 200;

export const CallerName = Schema.String.pipe(
  Schema.check(Schema.isMinLength(1), Schema.isMaxLength(CALLER_LENGTH)),
).annotate({
  description: `Who a write is for, as the ${CALLER_HEADER} request header names it: 1 to ${CALLER_LENGTH} characters.`,
});

const decodeCaller = Schema.decodeUnknownEffect(CallerName);

export const callerIn = (
  headers: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | null, InvalidRequest> => {
  const given = headers[CALLER_HEADER];
  return given === undefined
    ? Effect.succeed(null)
    : decodeCaller(given).pipe(
        Effect.mapError(
          ({ message }) => new InvalidRequest({ message: `${CALLER_HEADER}: ${message}` }),
        ),
      );
};
