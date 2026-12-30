import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Check, Copy } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { CopiedSchema, copy, CopyMessage, forgetCopied } from "#components/copying";
import { notifyFailure } from "#toasts/services/Notify";
import { ServerAddress } from "../queries/ServerAddress.ts";
import { Group, Groups, Row } from "./layout.ts";

export const AgentsSettings = Html.component({
  name: "AgentsSettings",
  model: Schema.Struct({ copied: CopiedSchema }),
  message: CopyMessage,
  queries: { address: { query: ServerAddress, args: () => ({}) } },
}).make({
  init: () => ({ copied: null }),
  update: {
    ClickedCopy: ($, { text }) => $.run(copy(text)),
    SucceededCopy: ($, { text }) => $.evolve({ copied: text }).run(forgetCopied),
    FailedCopy: ($, problem) => $.run(notifyFailure(problem)),
    CompletedCopied: ($) => $.evolve({ copied: null }),
  },
  view: (h, { copied }) => {
    const url = Option.getOrNull(AsyncResult.value(h.queries.address))?.mcpUrl;

    return Groups(h, [
      Group(h, "Connect", [
        Row(h, {
          label: "MCP server",
          hint: "Point an MCP client at this URL to let agents read and change your books, or run `reeve mcp` for stdio.",
          control: h.div.class("flex w-full gap-1").children(
            TextInput(h, {
              label: "MCP server",
              readOnly: true,
              class: "font-mono text-xs",
              value: url ?? "",
              onUpdate: () => CopyMessage.CompletedCopied(),
            }),
            Button(h, { size: "icon", variant: "outline", disabled: url === undefined })
              .attr("aria-label", "Copy MCP URL")
              .on("click", () =>
                url === undefined ? undefined : CopyMessage.ClickedCopy({ text: url }),
              )
              .children(Icon(h, copied === null ? Copy : Check)),
          ),
        }),
      ]),
    ]);
  },
});
