import { Effect, Redacted, Schema } from "effect";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";

export const FileSchema = Schema.instanceOf(File);

export const ReadKeyFile = Command.make(
  "ReadKeyFile",
  { args: { file: FileSchema }, mode: "switch" },
  ({ file }) =>
    HtmlFiles.readAsBytes(file).pipe(
      Effect.map((bytes) => Redacted.make(new TextDecoder().decode(bytes))),
      Effect.orElseSucceed(() => null),
    ),
);
