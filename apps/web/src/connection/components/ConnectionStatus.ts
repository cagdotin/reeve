import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Tooltip } from "@reeve/ui/tooltip";
import { HostFeatures } from "#host/components/HostFeatures";
import { STATUS_DOTS, STATUS_LABELS } from "../connection.ts";
import { Connection, ConnectionMessage } from "./Connection.ts";

const ConnectionStatusMessage = UiSchema.TaggedEnum({ ClickedRetry: {} });

export const ConnectionStatus = Html.component({
  name: "ConnectionStatus",
  model: Schema.Null,
  message: ConnectionStatusMessage,
  reads: { connection: Connection, host: HostFeatures },
}).make({
  init: () => null,
  update: ($) => $.send(Connection, ConnectionMessage.RequestedRetry()),
  view: (h) => {
    const { status } = h.reads.connection;
    const { demo, elsewhere } = h.reads.host;
    const place = demo ? "Demo · kept in this browser" : `On this computer · ${status}`;
    return Tooltip(h, {
      key: "status",
      text: STATUS_LABELS[status],
      view: (trigger) =>
        trigger(
          Button(h, {
            variant: "ghost",
            class: "gap-1.5 font-normal text-muted-foreground",
          }),
        )
          .attr("aria-label", STATUS_LABELS[status])
          .on("click", ConnectionStatusMessage.ClickedRetry())
          .children(
            h.span.class(cn("size-1.5 rounded-full", STATUS_DOTS[status])),
            elsewhere ? status : place,
          ),
    });
  },
});
