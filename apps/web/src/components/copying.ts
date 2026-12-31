import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { describeFailure, FailureSchema } from "#api/failure";
import { CopyText, WaitWhileCopied } from "./services/CopyText.ts";

export const CopiedSchema = Schema.NullOr(Schema.String);

export const CopyMessage = UiSchema.TaggedEnum({
  ClickedCopy: { text: Schema.String },
  SucceededCopy: { text: Schema.String },
  FailedCopy: FailureSchema.fields,
  CompletedCopied: {},
});

export const copy = (text: string) =>
  CopyText.make({ text }).pipe(
    Command.match({
      onSuccess: () => CopyMessage.SucceededCopy({ text }),
      onFailure: (problem) => CopyMessage.FailedCopy(describeFailure(problem)),
    }),
  );

export const forgetCopied = WaitWhileCopied.make().pipe(
  Command.map(() => CopyMessage.CompletedCopied()),
);
