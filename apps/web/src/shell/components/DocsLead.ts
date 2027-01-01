import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ArrowLeft, FileText } from "@reeve/ui/icons";
import { DOCS_ADDRESS } from "#docs/doc-tabs";
import { returnToApp } from "#navigation";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { Trail } from "./Trail.ts";

const DocsLeadMessage = UiSchema.TaggedEnum({ ClickedBack: {} });

export const DocsLead = Html.component({
  name: "DocsLead",
  props: Schema.Struct({ path: Schema.String }),
  model: Schema.Null,
  message: DocsLeadMessage,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: { ClickedBack: ($) => $.run(returnToApp($.reads.trail)) },
  view: (h) =>
    h.div
      .class("contents")
      .children(
        Button(h, { variant: "ghost", class: "h-7 app-no-drag" })
          .on("click", DocsLeadMessage.ClickedBack())
          .children(Icon(h, ArrowLeft), "Back to app"),
        h.props.path === DOCS_ADDRESS
          ? null
          : ButtonLink(h, DOCS_ADDRESS, { variant: "ghost", class: "h-7 app-no-drag" }).children(
              Icon(h, FileText),
              "Docs home",
            ),
        h.div.class("sr-only").children(SlotOutlet(h, "title").class("contents")),
      ),
});
