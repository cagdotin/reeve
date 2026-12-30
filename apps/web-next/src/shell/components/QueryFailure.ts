import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { FailureSchema } from "#api/failure";
import { Connection } from "#connection/components/Connection";
import { isDown } from "#connection/connection";
import { PageAlert } from "./PageAlert.ts";

export const QueryFailure = Html.component({
  name: "QueryFailure",
  props: Schema.Struct({ failure: FailureSchema, kept: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { connection: Connection },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { failure, kept } = h.props;

    const saidByConnection = kept && !failure.reachedServer && isDown(h.reads.connection.status);

    return h.div.class("contents").children(
      saidByConnection
        ? null
        : PageAlert(h, {
            key: "query-failure",
            variant: "error",
            title: kept ? "This could not be refreshed" : "This could not be loaded",
            description: failure.message,
          }),
    );
  },
});
