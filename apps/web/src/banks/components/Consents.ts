import { BankStatus } from "@reeve/contract/catalog";
import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { choosing, LinkStepSchema } from "../linking.ts";
import { ListBanks } from "../queries/ListBanks.ts";
import { LinkAccounts } from "../services/LinkAccounts.ts";
import { ConsentRow } from "./ConsentRow.ts";
import { LinkBankDialog } from "./LinkBankDialog.ts";

const ConsentsMessage = UiSchema.TaggedEnum({
  RequestedStep: { step: LinkStepSchema },
  ClosedDialog: {},
});

const ConsentsNoDeps = Html.component({
  name: "Consents",
  props: Schema.Struct({ status: BankStatus }),
  model: Schema.Struct({ open: Schema.Boolean, opened: Schema.Finite, start: LinkStepSchema }),
  message: ConsentsMessage,
}).make({
  init: () => ({ open: false, opened: 0, start: choosing() }),
  update: {
    RequestedStep: ($, { step }) =>
      $.evolve({ open: true, opened: (opened) => opened + 1, start: () => step }),
    ClosedDialog: ($) => $.evolve({ open: false }),
  },
  view: (h, { open, opened, start }) => {
    const { connections, links } = h.props.status;
    return h.div.children(
      connections.map((connection) =>
        ConsentRow(h, {
          key: connection.id,
          props: {
            connection,
            linked: links.filter((link) => link.connection === connection.id).length,
          },
          onEmit: { RequestedStep: ({ step }) => ConsentsMessage.RequestedStep({ step }) },
        }),
      ),
      h.div
        .key("add")
        .class("py-4")
        .children(
          Button(h)
            .on("click", ConsentsMessage.RequestedStep({ step: choosing() }))
            .children("Add a bank…"),
        ),
      LinkBankDialog(h, {
        key: `link:${opened}`,
        props: { open, start },
        onEmit: { Closed: () => ConsentsMessage.ClosedDialog() },
      }),
    );
  },
});

export const Consents = ConsentsNoDeps.pipe(
  Component.provide(Layer.mergeAll(LinkAccounts.layer, ListBanks.layer)),
);
