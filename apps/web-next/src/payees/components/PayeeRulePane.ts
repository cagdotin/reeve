import { PayeeActivity } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Pane } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { RuleDraftSchema } from "#rules/draft";
import { payeePane, PayeeRequestSchema } from "../request.ts";

const PayeeRulePaneMessage = UiSchema.TaggedEnum({ ClickedBack: {} });

export const PayeeRulePane = Html.component({
  name: "PayeeRulePane",
  props: Schema.Struct({ rule: RuleDraftSchema, back: PayeeActivity }),
  model: Schema.Null,
  message: PayeeRulePaneMessage,
}).make({
  init: () => null,
  update: ($) => $.send(Pane, payeePane.open(PayeeRequestSchema.Editing({ payee: $.props.back }))),
  view: (h) =>
    PaneFrame(h, {
      props: { title: h.props.rule.id === undefined ? "New rule" : "Edit rule" },
      slots: {
        body: h.p
          .class("text-sm text-muted-foreground")
          .children("The rule editor is not ported yet."),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", PayeeRulePaneMessage.ClickedBack())
              .children("Cancel"),
          ],
        }),
      },
    }),
});
