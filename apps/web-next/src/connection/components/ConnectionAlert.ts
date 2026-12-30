import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { PageAlert } from "#shell/components/PageAlert";
import { isDown } from "../connection.ts";
import { Connection, ConnectionMessage } from "./Connection.ts";

const ConnectionAlertMessage = UiSchema.TaggedEnum({ ClickedRetry: {} });

export const ConnectionAlert = Html.component({
  name: "ConnectionAlert",
  model: Schema.Null,
  message: ConnectionAlertMessage,
  reads: { connection: Connection },
}).make({
  init: () => null,
  update: ($) => $.send(Connection, ConnectionMessage.RequestedRetry()),
  view: (h) => {
    const { status } = h.reads.connection;
    const offline = status === "offline";

    return h.div.class("contents").children(
      isDown(status)
        ? PageAlert(h, {
            key: status,
            variant: offline ? "error" : "warning",
            title: offline ? "This page lost its connection" : "Reconnecting…",
            description:
              "Your books are safe on this computer. The page may be out of date until it reconnects.",
            action: Button(h, { variant: "ghost" })
              .on("click", ConnectionAlertMessage.ClickedRetry())
              .children("Retry"),
          })
        : null,
    );
  },
});
