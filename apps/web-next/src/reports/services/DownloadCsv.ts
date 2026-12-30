import { Effect, Schema } from "effect";
import { Command, Component } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";

export const DownloadCsv = Command.make(
  "reports/DownloadCsv",
  { args: { name: Schema.String, text: Schema.String } },
  ({ name, text }) =>
    HtmlFiles.download(new File([text], name, { type: "text/csv" })).pipe(
      Effect.as(Component.noop),
    ),
);
